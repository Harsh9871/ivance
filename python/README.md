# Pyivance

Lightweight Python observability, real-time SSE telemetry, and Glassmorphism Bento Grid dashboard sharing your **FastAPI**, **Flask**, or **Django** server port.

> Companion runtime to [`nodivance`](https://github.com/Harsh9871/ivance) and standalone Chrome DevTools extension [`devivance`](../devivance/README.md) (`v5.0.1`).

## Installation

```bash
pip install pyivance
```

## Quick Start

Create `config.pyivance.py` in your project root:

```python
CONFIG = {
    "app": {"name": "storefront-api", "environment": "production"},
    "dashboard": {"base_path": "/_pyivance"},
    "monitoring": {"server": True, "analytics": True, "jobs": True, "security": True},
}
```

### FastAPI
```python
from fastapi import FastAPI
import pyivance

app = FastAPI()
pyivance.fastapi(app)
```

### Flask
```python
from flask import Flask
import pyivance

app = Flask(__name__)
pyivance.flask(app)
```

### Django (`settings.py`)
```python
MIDDLEWARE = [
    "pyivance.django.PyivanceDjangoMiddleware",
    # ...
]
```

Visit **`http://localhost:<your-port>/_pyivance`** (or the `base_path` configured in `config.pyivance.py`).

---
*powered by pyivance - Raithatha Harsh*
