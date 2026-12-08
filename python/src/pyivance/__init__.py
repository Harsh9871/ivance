from .adapters.django_adapter import PyivanceDjangoMiddleware
from .adapters.fastapi_adapter import PyivanceASGIMiddleware
from .adapters.flask_adapter import PyivanceWSGIMiddleware
from .config.loader import define_config
from .sdk import PyivanceClient, default_client

__version__ = "4.4.0"

init = default_client.init
create = PyivanceClient
fastapi = default_client.fastapi
flask = default_client.flask
django = default_client.django
log = default_client.log
info = default_client.info
warn = default_client.warn
error = default_client.error
capture_error = default_client.capture_error
track_query = default_client.track_query
instrument_db = default_client.instrument_db
record_job = default_client.record_job
track_job = default_client.track_job
track_visitor = default_client.track_visitor
track_event = default_client.track_event
track_conversion = default_client.track_conversion
increment = default_client.increment
gauge = default_client.gauge
histogram = default_client.histogram
record_security_event = default_client.record_security_event
record_failed_login = default_client.record_failed_login
record_rate_limit = default_client.record_rate_limit
record_audit_event = default_client.record_audit_event
get_health = default_client.get_health
flush = default_client.flush
shutdown = default_client.shutdown

__all__ = [
    "__version__",
    "PyivanceASGIMiddleware",
    "PyivanceClient",
    "PyivanceDjangoMiddleware",
    "PyivanceWSGIMiddleware",
    "capture_error",
    "create",
    "default_client",
    "define_config",
    "django",
    "error",
    "fastapi",
    "flask",
    "flush",
    "gauge",
    "get_health",
    "histogram",
    "increment",
    "info",
    "init",
    "instrument_db",
    "log",
    "record_audit_event",
    "record_failed_login",
    "record_job",
    "record_rate_limit",
    "record_security_event",
    "shutdown",
    "track_conversion",
    "track_event",
    "track_job",
    "track_query",
    "track_visitor",
    "warn",
]
