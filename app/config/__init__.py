import os
import warnings

DATABASE_URL_ENV = 'DATABASE_URL'
DATABASE_URL_EXAMPLE = 'mysql+pymysql://root:123456789@127.0.0.1:3306/ip_actor_platform?charset=utf8mb4'
DATABASE_URL = DATABASE_URL_EXAMPLE

LLAMA_SERVER_URL = os.environ.get('LLAMA_SERVER_URL', 'http://127.0.0.1:8080/v1/chat/completions')
LLAMA_SERVER_MODEL = os.environ.get('LLAMA_SERVER_MODEL', 'local-model')
LLAMA_SERVER_TIMEOUT_SECONDS = int(os.environ.get('LLAMA_SERVER_TIMEOUT_SECONDS', '300'))
LLAMA_SERVER_MAX_TOKENS = int(os.environ.get('LLAMA_SERVER_MAX_TOKENS', '800'))
LLM_PROVIDER = os.environ.get('LLM_PROVIDER', 'siliconflow')
SILICONFLOW_BASE_URL = os.environ.get('SILICONFLOW_BASE_URL', 'https://api.siliconflow.cn/v1')
SILICONFLOW_MODEL = os.environ.get('SILICONFLOW_MODEL', 'Qwen/Qwen3.5-35B-A3B')
SILICONFLOW_MAX_TOKENS = int(os.environ.get('SILICONFLOW_MAX_TOKENS', '8192'))
SILICONFLOW_THINKING_BUDGET = int(os.environ.get('SILICONFLOW_THINKING_BUDGET', '2048'))
SILICONFLOW_API_KEY = os.environ.get('SILICONFLOW_API_KEY', 'sk-dhvvjqngxuazjycechdbcrfmttvqhmhoisvmraodpnyvnrxs')

OSS_PROVIDER = 'local-placeholder'
MINIO_ENDPOINT = '127.0.0.1:9000'
MINIO_BUCKET = 'ip-actor-platform'
MINIO_SECURE = False
ALIYUN_OSS_PUBLIC_BASE_URL = ''

# Aliyun OSS（兼容线上服务器 /root/.ossutilconfig 配置）
ALIYUN_OSS_CONFIG_PATH = os.environ.get('ALIYUN_OSS_CONFIG_PATH', '/root/.ossutilconfig')
ALIYUN_OSS_ENDPOINT = os.environ.get('ALIYUN_OSS_ENDPOINT', '')
ALIYUN_OSS_BUCKET = os.environ.get('ALIYUN_OSS_BUCKET', '')
ALIYUN_OSS_ACCESS_KEY_ID = os.environ.get('ALIYUN_OSS_ACCESS_KEY_ID', '')
ALIYUN_OSS_ACCESS_KEY_SECRET = os.environ.get('ALIYUN_OSS_ACCESS_KEY_SECRET', '')

REDIS_URL = 'redis://127.0.0.1:6379/0'
REDIS_CACHE_TTL_SECONDS = 3600

WECHAT_MINIAPP_APPID = os.environ.get('WECHAT_MINIAPP_APPID', '')
WECHAT_MINIAPP_SECRET = os.environ.get('WECHAT_MINIAPP_SECRET', '')
WECHAT_MINIAPP_MOCK_PHONE_NUMBER = os.environ.get('WECHAT_MINIAPP_MOCK_PHONE_NUMBER', '')
WECHAT_API_TIMEOUT_SECONDS = int(os.environ.get('WECHAT_API_TIMEOUT_SECONDS', '10'))

WEIBO_APP_KEY = os.environ.get('WEIBO_APP_KEY', '')
WEIBO_APP_SECRET = os.environ.get('WEIBO_APP_SECRET', '')
WEIBO_REDIRECT_URI = os.environ.get('WEIBO_REDIRECT_URI', '')
WEIBO_ACCESS_TOKEN = os.environ.get('WEIBO_ACCESS_TOKEN', '')
WEIBO_API_TIMEOUT_SECONDS = int(os.environ.get('WEIBO_API_TIMEOUT_SECONDS', '10'))

DEFAULT_SECRET_KEY = 'dev-only-insecure-secret-key'
SECRET_KEY = os.environ.get('SECRET_KEY', DEFAULT_SECRET_KEY)
TOKEN_TTL_SECONDS = int(os.environ.get('TOKEN_TTL_SECONDS', str(12 * 3600)))

if SECRET_KEY == DEFAULT_SECRET_KEY:
    warnings.warn(
        'SECRET_KEY is not set; using the built-in development key. '
        'Set the SECRET_KEY environment variable in production.',
        stacklevel=1,
    )
