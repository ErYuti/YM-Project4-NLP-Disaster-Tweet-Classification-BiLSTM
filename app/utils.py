"""Shared preprocessing and inference helpers for ReliefRadar."""
import re
import numpy as np
from tensorflow.keras.preprocessing.sequence import pad_sequences

MAX_LENGTH = 100

def clean_text(text):
    text = str(text).lower()
    text = re.sub(r"http\S+|www\S+", " ", text)
    text = re.sub(r"[^a-zA-Z\s]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()

def predict_probabilities(texts, model, tokenizer):
    cleaned = [clean_text(t) for t in texts]
    sequences = tokenizer.texts_to_sequences(cleaned)
    padded = pad_sequences(
        sequences, maxlen=MAX_LENGTH, padding="post", truncating="post"
    )
    return model.predict(padded, verbose=0)

def pack_prediction(probabilities, classes):
    index = int(np.argmax(probabilities))
    return {
        "predicted_class": classes[index],
        "confidence": float(probabilities[index]),
        "probabilities": {
            label: float(score)
            for label, score in zip(classes, probabilities)
        }
    }
