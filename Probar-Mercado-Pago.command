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
echo 'Ivy Donas · Prueba local de Mercado Pago'
echo 'Copiá solo las credenciales DE PRUEBA. No se muestran al pegarlas. Pulsá Enter después de cada una.'
read -rs 'pk?Public Key de prueba: '
echo
read -rs 'token?Access Token de prueba: '
echo
printf '%s\n%s\n' "$pk" "$token" | node server.mjs --test-cards
