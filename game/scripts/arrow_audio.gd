class_name ArrowAudio
extends AudioStreamPlayer

const SHORT := preload("res://audio/arrow_short.wav")
const MEDIUM := preload("res://audio/arrow_medium.wav")
const LONG := preload("res://audio/arrow_long.wav")


func play_extraction(length: int, duration: float) -> void:
	stream = SHORT if length <= 4 else (MEDIUM if length <= 12 else LONG)
	volume_db = -6.0
	pitch_scale = 0.35 / maxf(duration, 0.08)
	play()
