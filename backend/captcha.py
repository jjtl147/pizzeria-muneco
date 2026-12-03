"""Verificación de CAPTCHA en Flask; las claves secretas nunca llegan a React."""
import os

import httpx


class CaptchaError(Exception):
    def __init__(self, mensaje, status=400):
        self.status = status
        super().__init__(mensaje)


def configuracion():
    site_key = os.getenv('CAPTCHA_SITE_KEY', '').strip()
    secret = os.getenv('CAPTCHA_SECRET_KEY', '').strip()
    proveedor = os.getenv('CAPTCHA_PROVIDER', 'turnstile').strip()
    habilitado = bool(site_key or secret)
    if habilitado and (not site_key or not secret or proveedor not in ('turnstile', 'hcaptcha')):
        raise CaptchaError('La verificación de seguridad no está disponible. Intente más tarde.', 503)
    return {'habilitado': habilitado, 'proveedor': proveedor, 'site_key': site_key}


def verificar(data):
    config = configuracion()
    if not config['habilitado']:
        return
    token = data.get('captcha_token')
    if not isinstance(token, str) or not token.strip() or len(token) > 4096:
        raise CaptchaError('Complete la verificación de seguridad.')
    url = ('https://challenges.cloudflare.com/turnstile/v0/siteverify'
           if config['proveedor'] == 'turnstile' else 'https://api.hcaptcha.com/siteverify')
    try:
        response = httpx.post(url, data={
            'secret': os.environ['CAPTCHA_SECRET_KEY'].strip(), 'response': token.strip(),
        }, timeout=10)
        response.raise_for_status()
        resultado = response.json()
        if not isinstance(resultado, dict):
            raise ValueError('Respuesta inválida')
    except (httpx.HTTPError, ValueError):
        raise CaptchaError('No se pudo comprobar la verificación de seguridad. Intente nuevamente.', 503) from None
    if resultado.get('success') is not True:
        raise CaptchaError('La verificación de seguridad venció o no es válida. Complétela nuevamente.')
