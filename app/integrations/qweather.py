"""Server-configured QWeather dedicated host; never accept a request-provided host."""
import os
import re


def daily_forecast_url():
    host = os.environ.get("QWEATHER_API_HOST", "").strip().lower()
    if host.startswith("https://"):
        host = host[8:].rstrip("/")
    if not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+qweatherapi\.com", host):
        raise ValueError("和风天气 API Host 未配置或格式无效")
    return f"https://{host}/v7/weather/3d"
