"""Extract attributed questions from Stanford SQuAD 2.0 (CC BY-SA 4.0).

Usage: python3 scripts/prepare-glinter-squad.py PATH_TO_TRAIN_V2_JSON
Source: https://rajpurkar.github.io/SQuAD-explorer/dataset/train-v2.0.json
"""
import json
import re
import sys
from pathlib import Path

if len(sys.argv) != 2:
    raise SystemExit(__doc__)
source = json.loads(Path(sys.argv[1]).read_text())
valid = re.compile(r"[a-z0-9 ,.?':/-]{3,120}\Z")
questions = sorted({text for article in source['data'] for paragraph in article['paragraphs']
                    for item in paragraph['qas']
                    if (text := item['question'].strip().lower()) and valid.fullmatch(text)})
output = Path(__file__).resolve().parents[1] / 'public/models/squad-queries.json'
output.write_text(json.dumps(questions, separators=(',', ':')) + '\n')
print(f'{len(questions):,} SQuAD 2.0 questions')
