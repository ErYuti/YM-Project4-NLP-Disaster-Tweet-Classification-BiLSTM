"""
ReliefRadar - Disaster Tweet Classification
Backend: Flask
Model: Selected BiLSTM
"""

import json
import logging
import pickle
from pathlib import Path

import numpy as np
from flask import Flask, jsonify, render_template, request
from tensorflow.keras.models import load_model

from app.utils import clean_text, predict_probabilities, pack_prediction


# --------------------------------------------------
# 1. PROJECT PATHS
# --------------------------------------------------

ROOT_DIR = Path(__file__).resolve().parent

MODEL_DIR = ROOT_DIR / "models"
TEMPLATE_DIR = ROOT_DIR / "templates"
STATIC_DIR = ROOT_DIR / "static"

MODEL_PATH = MODEL_DIR / "model.keras"
TOKENIZER_PATH = MODEL_DIR / "tokenizer.pkl"
CLASSES_PATH = MODEL_DIR / "classes.json"


# --------------------------------------------------
# 2. LOGGING
# --------------------------------------------------

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ReliefRadar")


# --------------------------------------------------
# 3. CHECK REQUIRED FILES
# --------------------------------------------------

required_files = [
    MODEL_PATH,
    TOKENIZER_PATH,
    CLASSES_PATH,
    TEMPLATE_DIR / "index.html",
    STATIC_DIR / "style.css",
    STATIC_DIR / "script.js",
]

missing_files = [str(path) for path in required_files if not path.exists()]

if missing_files:
    raise FileNotFoundError(
        "Required project files are missing:\n" + "\n".join(missing_files)
    )


# --------------------------------------------------
# 4. LOAD MODEL AND PREPROCESSING ARTIFACTS
# --------------------------------------------------

logger.info("Loading BiLSTM model...")
model = load_model(MODEL_PATH)
logger.info("BiLSTM model loaded successfully.")

with open(TOKENIZER_PATH, "rb") as file:
    tokenizer = pickle.load(file)

with open(CLASSES_PATH, "r", encoding="utf-8") as file:
    classes = json.load(file)

if not isinstance(classes, list) or not classes:
    raise ValueError("classes.json must contain a non-empty list.")

if len(classes) != model.output_shape[-1]:
    raise ValueError(
        "The number of labels in classes.json does not match the model output."
    )

logger.info("Tokenizer loaded successfully.")
logger.info("Loaded %s class labels.", len(classes))


# --------------------------------------------------
# 5. INITIALIZE FLASK
# --------------------------------------------------

app = Flask(
    __name__,
    template_folder=str(TEMPLATE_DIR),
    static_folder=str(STATIC_DIR),
    static_url_path="/static",
)

app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024  # 2 MB


# --------------------------------------------------
# 6. HELPER: VALIDATE JSON REQUEST
# --------------------------------------------------

def get_json_body():
    body = request.get_json(silent=True)

    if not isinstance(body, dict):
        return None

    return body


# --------------------------------------------------
# 7. HOMEPAGE
# --------------------------------------------------

@app.get("/")
def home():
    return render_template("index.html")


# --------------------------------------------------
# 8. HEALTH CHECK
# --------------------------------------------------

@app.get("/health")
def health():
    return jsonify({
        "ok": True,
        "message": "ReliefRadar Flask API is running.",
        "model": "BiLSTM",
        "classes": len(classes),
    })


# --------------------------------------------------
# 9. SINGLE TWEET PREDICTION
# --------------------------------------------------

@app.post("/predict")
def predict():
    body = get_json_body()

    if body is None:
        return jsonify({"detail": "Request body must be valid JSON."}), 400

    text = body.get("text")

    if not isinstance(text, str) or not text.strip():
        return jsonify({"detail": "Please provide a non-empty tweet in 'text'."}), 400

    if len(text) > 1000:
        return jsonify({"detail": "Tweet must not exceed 1000 characters."}), 400

    try:
        if not clean_text(text):
            return jsonify({
                "detail": "Tweet has no usable words after cleaning."
            }), 400

        probabilities = predict_probabilities([text], model, tokenizer)
        result = pack_prediction(probabilities[0], classes)

        return jsonify(result)

    except Exception:
        logger.exception("Single tweet prediction failed.")
        return jsonify({
            "detail": "Prediction failed. Check the backend terminal."
        }), 500


# --------------------------------------------------
# 10. BATCH TWEET PREDICTION
# --------------------------------------------------

@app.post("/predict_batch")
def predict_batch():
    body = get_json_body()

    if body is None:
        return jsonify({"detail": "Request body must be valid JSON."}), 400

    texts = body.get("texts")

    if not isinstance(texts, list) or not texts:
        return jsonify({
            "detail": "'texts' must be a non-empty list."
        }), 400

    if len(texts) > 500:
        return jsonify({
            "detail": "A maximum of 500 tweets can be processed per request."
        }), 400

    if not all(isinstance(text, str) for text in texts):
        return jsonify({
            "detail": "Every item in 'texts' must be a string."
        }), 400

    try:
        valid_indices = [
            index for index, text in enumerate(texts) if clean_text(text)
        ]

        results = [None] * len(texts)

        if valid_indices:
            valid_texts = [texts[index] for index in valid_indices]
            probabilities = predict_probabilities(
                valid_texts, model, tokenizer
            )

            for index, probability in zip(valid_indices, probabilities):
                results[index] = pack_prediction(probability, classes)

        return jsonify({
            "total_tweets": len(results),
            "classified": len(valid_indices),
            "results": results,
        })

    except Exception:
        logger.exception("Batch prediction failed.")
        return jsonify({
            "detail": "Batch prediction failed. Check the backend terminal."
        }), 500


# --------------------------------------------------
# 11. MODEL METRICS
# --------------------------------------------------

@app.get("/metrics")
def metrics():
    metrics_path = MODEL_DIR / "metrics.json"

    if not metrics_path.exists():
        return jsonify({
            "detail": "metrics.json not found. Run the final model evaluation first."
        }), 404

    try:
        with open(metrics_path, "r", encoding="utf-8") as file:
            return jsonify(json.load(file))
    except Exception:
        logger.exception("Could not read model metrics.")
        return jsonify({"detail": "Could not read metrics.json."}), 500


# --------------------------------------------------
# 12. WORD-LEVEL EXPLANATION
# --------------------------------------------------

@app.post("/explain")
def explain():
    body = get_json_body()

    if body is None:
        return jsonify({"detail": "Request body must be valid JSON."}), 400

    text = body.get("text")

    if not isinstance(text, str) or not text.strip():
        return jsonify({"detail": "Please provide a non-empty tweet in 'text'."}), 400

    if len(text) > 1000:
        return jsonify({"detail": "Tweet must not exceed 1000 characters."}), 400

    try:
        words = clean_text(text).split()[:60]

        if not words:
            return jsonify({
                "detail": "Tweet has no usable words after cleaning."
            }), 400

        base_probabilities = predict_probabilities(
            [" ".join(words)], model, tokenizer
        )[0]

        predicted_index = int(np.argmax(base_probabilities))
        predicted_class = classes[predicted_index]

        variations = [
            " ".join(words[:index] + words[index + 1:]) or "x"
            for index in range(len(words))
        ]

        variation_probabilities = predict_probabilities(
            variations, model, tokenizer
        )

        impacts = (
            base_probabilities[predicted_index]
            - variation_probabilities[:, predicted_index]
        )

        explanation = [
            {"word": word, "impact": float(impact)}
            for word, impact in zip(words, impacts)
        ]

        return jsonify({
            "predicted_class": predicted_class,
            "words": explanation,
        })

    except Exception:
        logger.exception("Word explanation failed.")
        return jsonify({
            "detail": "Explanation failed. Check the backend terminal."
        }), 500


# --------------------------------------------------
# 13. ERROR HANDLERS
# --------------------------------------------------

@app.errorhandler(404)
def not_found(_error):
    return jsonify({"detail": "The requested endpoint was not found."}), 404


@app.errorhandler(413)
def request_too_large(_error):
    return jsonify({"detail": "The uploaded request is too large."}), 413


@app.errorhandler(500)
def internal_server_error(_error):
    return jsonify({"detail": "An internal server error occurred."}), 500


# --------------------------------------------------
# 14. RUN APPLICATION
# --------------------------------------------------

if __name__ == "__main__":
    logger.info("-----------------------------------")
    logger.info("ReliefRadar Flask application is ready.")
    logger.info("Model: BiLSTM")
    logger.info("Classes: %s", len(classes))
    logger.info("Open: http://127.0.0.1:8000")
    logger.info("-----------------------------------")

    app.run(
        host="127.0.0.1",
        port=8000,
        debug=True,
        use_reloader=False,
    )
