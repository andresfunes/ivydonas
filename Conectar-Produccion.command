#!/bin/zsh -f
set -eu
cd "${0:A:h}"
if ! command -v node >/dev/null; then
  if command -v fnm >/dev/null; then
    eval "$(fnm env --shell zsh)"
  elif [[ -x /opt/homebrew/bin/fnm ]]; then
    eval "$(/opt/homebrew/bin/fnm env --shell zsh)"
  fi
fi
if ! command -v node >/dev/null; then
  echo 'Necesitás Node 24. Abrí este archivo desde tu terminal de desarrollo.'
  exit 1
fi
umask 077
echo 'Ivy Donas · Conectar Mercado Pago a Cloudflare · COBROS DESACTIVADOS'
echo 'En Mercado Pago Developers elegí Ivy Donas → Credenciales → Producción.'
echo 'Pegá cada valor y pulsá Enter. Los datos quedan ocultos.'
echo 'Se guardarán como secretos del Worker ivy-donas. No ingreses Client Secret ni contraseñas.'
read -rs 'pk?1. Public Key de producción: '
echo
read -rs 'token?2. Access Token de producción: '
echo
echo 'En Configuración de webhooks → Producción, copiá la firma secreta del evento Order.'
read -rs 'firma?3. Firma secreta del webhook de producción: '
echo
printf '%s\n%s\n%s\n' "$pk" "$token" "$firma" | node conectar-produccion.mjs
