# Run once: builds a ready-made E2B sandbox so packages aren't reinstalled each time
from dotenv import load_dotenv
from e2b import Template, default_build_logger

load_dotenv()
template = Template().from_python_image("3.12").pip_install(["numpy", "scipy", "sympy"])
Template.build(template, "tutor-sandbox", on_build_logs=default_build_logger())