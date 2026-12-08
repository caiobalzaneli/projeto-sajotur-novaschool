"""Transcrição local dos áudios dos motoristas (Whisper, via faster-whisper).

Roda como processo auxiliar do server.js: lê pedidos em JSON (um por linha) na entrada padrão
e responde em JSON (um por linha) na saída padrão. O áudio não sai do computador.

Pedido:   {"id": "...", "arquivo": "C:/.../data/midia/<id>-audio.webm"}
Resposta: {"id": "...", "texto": "..."}  ou  {"id": "...", "erro": "..."}
"""
import json
import os
import sys

# Vocabulário da oficina: ajuda o modelo a acertar termos técnicos.
CONTEXTO = (
    "Relato de defeito em ônibus feito por motorista. Termos comuns: freio, pastilha, lona, "
    "embreagem, câmbio, direção, suspensão, bolsa de ar, pneu, roda, motor, correia, alternador, "
    "bateria, Arla, radiador, ar-condicionado, para-brisa, limpador, lâmpada, farol, porta, poltrona."
)


def responder(dados):
    sys.stdout.write(json.dumps(dados) + "\n")
    sys.stdout.flush()


def main():
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        responder({"falha": "faster-whisper não instalado (pip install faster-whisper)"})
        return 1

    nome = os.environ.get("WHISPER_MODELO", "small")
    try:
        # Na primeira vez o modelo é baixado da internet (small: cerca de 500 MB) e fica guardado.
        modelo = WhisperModel(nome, device="cpu", compute_type="int8")
    except Exception as e:  # sem internet na primeira vez, disco cheio, etc.
        responder({"falha": f"não foi possível carregar o modelo {nome}: {e}"[:400]})
        return 1

    responder({"pronto": True, "modelo": nome})
    for linha in sys.stdin:
        if not linha.strip():
            continue
        pedido = {}
        try:
            pedido = json.loads(linha)
            segmentos, _ = modelo.transcribe(
                pedido["arquivo"], language="pt", vad_filter=True, beam_size=5, initial_prompt=CONTEXTO
            )
            texto = " ".join(s.text.strip() for s in segmentos).strip()
            responder({"id": pedido["id"], "texto": texto})
        except Exception as e:
            responder({"id": pedido.get("id"), "erro": str(e)[:400]})
    return 0


if __name__ == "__main__":
    sys.exit(main())
