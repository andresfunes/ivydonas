.DEFAULT_GOAL := help
.PHONY: dev test help

dev:
	npm start

test:
	npm test

help:
	@echo 'make dev  — Iniciar la app local (http://127.0.0.1:4173)'
	@echo 'make test — Ejecutar los tests'
