# /// script
# requires-python = ">=3.10,<3.13"
# dependencies = [
#   "kokoro==0.9.4",
#   "misaki[en]==0.9.4",
#   "soundfile==0.13.1",
#   "en-core-web-sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl",
# ]
#
# [tool.uv]
# exclude-newer = "2025-12-01T00:00:00Z"  # the English word lists of Kokoro do not work with a newer torch
# ///
"""Says texts with Kokoro and writes an mp3 file for each. make_speech.mjs starts this script with uv.

Reads a JSON list of {"voice", "speed", "before", "say", "after", "out"} from stdin. The voice says before + say + after, and only the
sound of say comes in the file: the voice is weak in a text of one short word.
"""
import json
import sys
import warnings

warnings.filterwarnings("ignore")  # torch warns about the code of Kokoro

import numpy as np
import soundfile as sf
import torch
from kokoro import KPipeline

RATE = 24000
LOUDNESS = 0.1  # RMS of the voice: short words and long sentences sound equally loud
PEAK = 0.95


def finish(sound):
    """Cuts the silence at both ends, gives each sound the same loudness, and adds a short rest, so no player cuts off the first sound."""
    loud = np.flatnonzero(np.abs(sound) > 0.01 * np.abs(sound).max())
    sound = sound[max(0, loud[0] - RATE // 50) : loud[-1] + RATE // 20]
    voice = sound[np.abs(sound) > 0.05 * np.abs(sound).max()]
    sound = sound * min(LOUDNESS / np.sqrt(np.mean(voice**2)), PEAK / np.abs(sound).max())
    return np.concatenate([np.zeros(RATE // 20), sound, np.zeros(RATE // 8)]).astype(np.float32)


def whole(pipeline, job):
    return np.concatenate([part.audio.numpy() for part in pipeline(job["say"], voice=job["voice"], speed=job["speed"])])


def cut(pipeline, job):
    """The sound of job["say"] in its sentence. The model gives the duration of each phoneme, in steps of 600 samples."""
    model, pack = pipeline.model, pipeline.load_voice(job["voice"])
    known = lambda text: "".join(c for c in pipeline.g2p(text)[0] if model.vocab.get(c) is not None)
    sentence, word, near = known(job["before"] + job["say"] + job["after"]), known(job["say"]), len(known(job["before"]))
    places = [i for i in range(len(sentence)) if sentence.startswith(word, i)]
    if not places:
        sys.exit(f'"{job["say"]}" klinkt anders in "{job["before"]}[…]{job["after"]}". Kies een andere zin.')
    start = min(places, key=lambda i: abs(i - near))
    result = model(sentence, pack[len(sentence) - 1].to(model.device), job["speed"], return_output=True)
    ends = np.cumsum(result.pred_dur.cpu().numpy()) * 600  # the first one is the start of the sentence
    sound = result.audio.numpy()[max(0, ends[start] - RATE * 3 // 100) : ends[start + len(word)] + RATE * 6 // 100].copy()
    fade = np.linspace(0, 1, RATE // 100)
    sound[: len(fade)] *= fade
    sound[-len(fade) :] *= fade[::-1]
    return sound


def main():
    jobs = json.load(sys.stdin)
    pipelines = {}
    for n, job in enumerate(jobs, 1):
        # The first letter of a voice is its language in Kokoro, such as f for French and b for British English.
        language = job["voice"][0]
        if language not in pipelines:
            pipelines[language] = KPipeline(lang_code=language, repo_id="hexgrad/Kokoro-82M")
        torch.manual_seed(0)  # the model uses chance: without a seed, the same text sounds a bit different each time
        sound = (cut if job["before"] or job["after"] else whole)(pipelines[language], job)
        sf.write(job["out"], finish(sound), RATE, format="MP3")
        print(f"  {n}/{len(jobs)} {job['say']}", file=sys.stderr, flush=True)


main()
