#!/usr/bin/env node
import { readFileSync } from 'node:fs'

const MODEL_EXT =
  /\.(pt|pth|ckpt|safetensors|onnx|pb|tflite|h5|hdf5|keras|pkl|pickle|joblib|gguf|ggml|mlmodel|mar|engine|trt|ncnn)$/i

const DATASET_EXT =
  /\.(parquet|feather|arrow|ipc|tfrecords?|npz|npy|zarr|lmdb|avro|orc|mat|sav|dta|rds|rdata|csv|tsv|jsonl|ndjson)$/i

const NOTEBOOK_EXT = /\.ipynb$/i

const PROTECTED_DIRS = [
  /(^|\/)(trained_models|weights|checkpoints|mlruns|wandb|model_registry|model_artifacts)(\/|$)/i,
  /(^|\/)runs\/(train|detect|classify|segment|pose|val|predict)(\/|$)/i,
  /(^|\/)(datasets?|feature_store|annotations|labels|corpus|embeddings)(\/|$)/i,
  /(^|\/)data\/(raw|processed|interim|external|splits|training|train|val|test)(\/|$)/i,
  /(^|\/)(great_expectations|feast|dags)(\/|$)/i,
  /(^|\/)plant_disease_detection\/(trained_models|weights|runs|app\/ml|1_scripts)(\/|$)/i,
  /(^|\/)backend\/agriquill\/(data|research)(\/|$)/i,
]

const ML_SCRIPT_NAME =
  /(^|\/)(train|retrain|finetune|fine_tune|pretrain|hyperopt|sweep|distill|quantize|prune|export_model|convert_model|prepare_data|preprocess|feature_eng|split_data|augment|etl|elt|ingest_data|data_pipeline|backtest)[\w-]*\.(py|sh|ps1|r|jl)$/i

const MLOPS_CONFIG =
  /(^|\/)(dvc\.ya?ml|dvc\.lock|[^/]+\.dvc|MLproject|dbt_project\.ya?ml|prefect\.ya?ml|feature_store\.ya?ml|dataset\.ya?ml|data\.ya?ml|hyp[_-]?[\w-]*\.ya?ml|sweep\.ya?ml)$/i

const ML_CLI_RULES = [
  [/\byolo\b[^\n]*\b(train|val|predict|export|tune|benchmark)\b/i, 'running YOLO model training/eval/export'],
  [/\b(torchrun|deepspeed|axolotl|llamafactory-cli|fairseq-train)\b/i, 'running distributed/ML training'],
  [/\baccelerate\s+launch\b/i, 'running Hugging Face Accelerate training'],
  [/\blightning\s+(fit|validate|test|predict)\b/i, 'running PyTorch Lightning job'],
  [/\b(wandb|mlflow|optuna|tensorboard)\b/i, 'invoking ML experiment tracking/tuning CLI'],
  [/\bdvc\s+(push|pull|repro|add|remove|gc|checkout|commit|exp)\b/i, 'mutating DVC dataset/model pipeline'],
  [/\bdbt\s+(run|build|seed|snapshot|freshness|clean)\b/i, 'running dbt data engineering transformation'],
  [/\b(airflow|spark-submit|dagster)\b/i, 'running data engineering orchestrator/Spark job'],
  [/\bray\s+(job|submit)\b/i, 'submitting Ray ML/data job'],
  [/\bprefect\s+deployment\b/i, 'modifying/running Prefect data pipeline'],
  [/\bkaggle\s+(datasets|competitions|models)\b/i, 'accessing/modifying Kaggle datasets or models'],
  [/\b(huggingface-cli|hf)\s+(download|upload|repo)\b/i, 'downloading/uploading Hugging Face models or datasets'],
  [/\b(jupyter\s+(nbconvert|execute)|papermill)\b/i, 'executing a Jupyter notebook'],
  [
    /\b(python3?|py|uv\s+run|Rscript|julia)\b[^\n]*\b(train|retrain|finetune|fine_tune|pretrain|hyperopt|sweep|distill|quantize|prune|export_model|convert_model|prepare_data|preprocess|feature_eng|split_data|augment|etl|elt|ingest_data|data_pipeline|backtest)[\w-]*\.(py|r|jl)\b/i,
    'running an ML training, evaluation, or data-engineering script',
  ],
  [
    /\b(model\.fit|Trainer\(|torch\.save\(|joblib\.dump\(|pickle\.dump\(|\.to_parquet\(|\.to_csv\()/i,
    'executing inline ML training or model/dataset serialization',
  ],
]

const MUTATING_CMD =
  /(^|[;&|]\s*)(rm|del|erase|rmdir|Remove-Item|mv|move|Move-Item|cp|copy|Copy-Item|truncate|chmod|git\s+restore|git\s+checkout\s+--)\b|\bsed\s+-i\b|(^|[^<>])>>?(?!&)/i

const PROTECTED_CMD_TARGET =
  /\.(pt|pth|ckpt|safetensors|onnx|pb|tflite|h5|hdf5|keras|pkl|pickle|joblib|gguf|ggml|parquet|feather|arrow|tfrecords?|npz|npy|zarr|lmdb|avro|orc|csv|tsv|jsonl|ndjson|ipynb)\b|(?:^|[\s"'/\\])(trained_models|weights|checkpoints|datasets?|mlruns|wandb|feature_store|annotations|labels|model_registry|runs[/\\](?:train|detect|classify|segment|pose)|data[/\\](?:raw|processed|interim|external|splits)|plant_disease_detection[/\\](?:trained_models|weights|runs|app[/\\]ml|1_scripts)|backend[/\\]agriquill[/\\](?:data|research))(?:[/\\\s"']|$)/i

function normalizePath(p) {
  return String(p || '').replace(/\\/g, '/')
}

export function checkPath(rawPath) {
  const p = normalizePath(rawPath)
  if (!p) return null
  if (MODEL_EXT.test(p)) return `modifying ML model artifact (${p})`
  if (DATASET_EXT.test(p)) return `modifying dataset file (${p})`
  if (NOTEBOOK_EXT.test(p)) return `modifying Jupyter notebook (${p})`
  if (MLOPS_CONFIG.test(p)) return `modifying ML/data-pipeline config (${p})`
  if (ML_SCRIPT_NAME.test(p)) return `modifying ML training or data-engineering script (${p})`
  if (PROTECTED_DIRS.some((re) => re.test(p))) return `modifying file inside protected ML/data directory (${p})`
  return null
}

export function checkCommand(rawCommand) {
  const cmd = String(rawCommand || '')
  if (!cmd.trim()) return null
  const hit = ML_CLI_RULES.find(([re]) => re.test(cmd))
  if (hit) return hit[1]
  if (MUTATING_CMD.test(cmd) && PROTECTED_CMD_TARGET.test(cmd)) {
    return 'mutating or deleting ML model, dataset, or training artifacts via shell'
  }
  return null
}

export function verdict(input) {
  const tool = String(input?.tool_name || '')
  const ti = input?.tool_input || {}
  if (tool === 'NotebookEdit') {
    return `modifying Jupyter notebook (${normalizePath(ti.notebook_path || ti.file_path || 'unknown')})`
  }
  if (tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit') {
    return checkPath(ti.file_path || ti.path)
  }
  if (tool === 'Bash' || tool === 'PowerShell') {
    return checkCommand(ti.command)
  }
  return null
}

if (process.argv[2] === '--self-test') {
  const shouldAsk = [
    { tool_name: 'Write', tool_input: { file_path: 'plant_disease_detection/trained_models/Group_1/best.pt' } },
    { tool_name: 'Edit', tool_input: { file_path: 'C:\\proj\\datasets\\crop_labels.csv' } },
    { tool_name: 'Write', tool_input: { file_path: 'data/raw/sensors.parquet' } },
    { tool_name: 'Edit', tool_input: { file_path: 'scripts/train_classifier.py' } },
    { tool_name: 'Edit', tool_input: { file_path: 'pipelines/etl_weather.py' } },
    { tool_name: 'Edit', tool_input: { file_path: 'dvc.yaml' } },
    { tool_name: 'Edit', tool_input: { file_path: 'dbt_project.yml' } },
    { tool_name: 'NotebookEdit', tool_input: { notebook_path: 'notebooks/eda.ipynb' } },
    { tool_name: 'Edit', tool_input: { file_path: 'plant_disease_detection/app/ml/inference.py' } },
    { tool_name: 'Edit', tool_input: { file_path: 'backend/agriquill/research/calibration.py' } },
    { tool_name: 'Bash', tool_input: { command: 'python train_yolo.py --epochs 50' } },
    { tool_name: 'Bash', tool_input: { command: 'yolo classify train data=crops model=yolov8n-cls.pt' } },
    { tool_name: 'Bash', tool_input: { command: 'torchrun --nproc_per_node=4 finetune.py' } },
    { tool_name: 'Bash', tool_input: { command: 'dbt run --select marts' } },
    { tool_name: 'Bash', tool_input: { command: 'dvc repro' } },
    { tool_name: 'Bash', tool_input: { command: 'rm weights/best.pt' } },
    { tool_name: 'PowerShell', tool_input: { command: 'Remove-Item datasets\\train.parquet' } },
    { tool_name: 'Bash', tool_input: { command: 'papermill eda.ipynb out.ipynb' } },
  ]
  const shouldAllow = [
    { tool_name: 'Edit', tool_input: { file_path: 'apps/agroguard-web/src/features/farm-simulation/FarmMapView.tsx' } },
    { tool_name: 'Edit', tool_input: { file_path: 'backend/agriquill/agriquill/api/main.py' } },
    { tool_name: 'Edit', tool_input: { file_path: 'backend/agroguard/app/models/user.py' } },
    { tool_name: 'Write', tool_input: { file_path: 'apps/agroguard-web/src/models/farm.ts' } },
    { tool_name: 'Edit', tool_input: { file_path: 'package.json' } },
    { tool_name: 'Edit', tool_input: { file_path: 'README.md' } },
    { tool_name: 'Bash', tool_input: { command: 'npm run typecheck' } },
    { tool_name: 'Bash', tool_input: { command: 'python -m pytest -q' } },
    { tool_name: 'Bash', tool_input: { command: 'python -m ruff check agriquill tests' } },
    { tool_name: 'Bash', tool_input: { command: 'git status --short --branch' } },
    { tool_name: 'Bash', tool_input: { command: 'ls plant_disease_detection/trained_models' } },
    { tool_name: 'PowerShell', tool_input: { command: 'Get-ChildItem datasets' } },
  ]
  const wrongAsk = shouldAsk.filter((x) => !verdict(x))
  const wrongAllow = shouldAllow.filter((x) => verdict(x))
  if (wrongAsk.length || wrongAllow.length) {
    console.error('self-test failed:', { wrongAsk, wrongAllow })
    process.exit(1)
  }
  console.log(`self-test passed (${shouldAsk.length} ask, ${shouldAllow.length} allow)`)
  process.exit(0)
}

let input = {}
try {
  input = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, '') || '{}')
} catch {
  process.exit(0)
}

const reason = verdict(input)
if (reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
        permissionDecisionReason: `ML/Data guardrail: ${reason}. Confirm before modifying ML models, datasets, or training/data pipelines.`,
      },
    }) + '\n',
  )
}
