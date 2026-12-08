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


def decodificar(arquivo):
    """Abre o áudio (webm, m4a, ogg...) e devolve 16 kHz mono em float32, como o Whisper espera.

    Faz o mesmo que o decode_audio do faster-whisper, mas sem a opção metadata_errors,
    que o PyAV 19 removeu (o faster-whisper 1.2.1 ainda a usa e falha com
    "open() got an unexpected keyword argument 'metadata_errors'").
    """
    import av
    import numpy as np

    reamostrador = av.audio.resampler.AudioResampler(format="s16", layout="mono", rate=16000)
    partes = []
    with av.open(arquivo, mode="r") as container:
        quadros = container.decode(audio=0)
        while True:
            try:
                quadro = next(quadros)
            except StopIteration:
                break
            except av.error.InvalidDataError:
                continue  # quadro corrompido (comum no fim de gravações do celular)
            for q in reamostrador.resample(quadro):
                partes.append(q.to_ndarray().reshape(-1))
        for q in reamostrador.resample(None):  # esvazia o que ficou no reamostrador
            partes.append(q.to_ndarray().reshape(-1))
    if not partes:
        return np.zeros(0, dtype=np.float32)
    return np.concatenate(partes).astype(np.float32) / 32768.0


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
            audio = decodificar(pedido["arquivo"])
            if audio.size < 1600:  # menos de 0,1 s: nada para transcrever
                responder({"id": pedido["id"], "texto": ""})
                continue
            segmentos, _ = modelo.transcribe(
                audio, language="pt", vad_filter=True, beam_size=5, initial_prompt=CONTEXTO
            )
            texto = " ".join(s.text.strip() for s in segmentos).strip()
            responder({"id": pedido["id"], "texto": texto})
        except Exception as e:
            responder({"id": pedido.get("id"), "erro": str(e)[:400]})
    return 0


if __name__ == "__main__":
    sys.exit(main())
