"""Substitui o Whisper nos testes: responde como o transcrever.py, sem baixar modelo."""
import json
import sys

print(json.dumps({"pronto": True, "modelo": "falso"}), flush=True)
for linha in sys.stdin:
    pedido = json.loads(linha)
    with open(pedido["arquivo"], "rb") as f:
        conteudo = f.read()
    if conteudo == b"quebrado":
        print(json.dumps({"id": pedido["id"], "erro": "arquivo de audio invalido"}), flush=True)
    elif conteudo == b"silencio":
        print(json.dumps({"id": pedido["id"], "texto": ""}), flush=True)
    else:
        print(json.dumps({"id": pedido["id"], "texto": "Pedal do freio baixo, puxando para a direita."}), flush=True)
