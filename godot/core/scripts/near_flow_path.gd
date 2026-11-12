extends RefCounted

# Local guidance only: build a new body one cell at a time, never clone a shape.
static func add_reference(index: Dictionary, cells: Array, allowed: Dictionary) -> void:
	for i: int in cells.size():
		var cell: Vector2i = cells[i]
		if allowed.has(cell):
			index[cell] = {"path": cells, "index": i}


static func distance_to_body(cell: Vector2i, index: Dictionary) -> int:
	var nearest := 4
	for dy: int in range(-3, 4):
		for dx: int in range(-3, 4):
			var distance := absi(dx) + absi(dy)
			if distance > 0 and distance < nearest and index.has(cell + Vector2i(dx, dy)):
				nearest = distance
	return nearest


static func choose_head(free: Array, occupied: Dictionary, index: Dictionary, rng: RandomNumberGenerator, uniformity: float, proximity: float) -> Vector2i:
	var head: Vector2i = free[rng.randi_range(0, free.size() - 1)]
	var best := INF
	for sample: int in 16:
		var candidate: Vector2i = free[rng.randi_range(0, free.size() - 1)]
		if occupied.has(candidate):
			continue
		var nearby := 0
		if uniformity > 0.0:
			for dy: int in range(-4, 5):
				for dx: int in range(-4, 5):
					if dx * dx + dy * dy <= 16 and occupied.has(candidate + Vector2i(dx, dy)):
						nearby += 1
		var score := uniformity * float(nearby) / 49.0 + proximity * float(distance_to_body(candidate, index)) / 4.0
		if score < best:
			best = score
			head = candidate
	return head


static func guide_step(current: Vector2i, options: Array, index: Dictionary, previous: Dictionary, rng: RandomNumberGenerator) -> Dictionary:
	var best := -INF
	var choices: Array = []
	for dy: int in range(-2, 3):
		for dx: int in range(-2, 3):
			var distance := absi(dx) + absi(dy)
			if distance == 0 or distance > 2:
				continue
			var nearby := current + Vector2i(dx, dy)
			if not index.has(nearby):
				continue
			var entry: Dictionary = index[nearby]
			var path: Array = entry["path"]
			var position: int = entry["index"]
			for direction: int in [-1, 1]:
				var next_index := position + direction
				if next_index < 0 or next_index >= path.size() or not index.has(path[next_index]):
					continue
				var source_step: Vector2i = path[next_index] - nearby
				var next := current + source_step
				if not options.has(next):
					continue
				var score := 4.0 - float(distance)
				if previous.get("cell", Vector2i(-999, -999)) == nearby and int(previous.get("direction", 0)) == direction:
					score += 10.0
				if score > best:
					best = score
					choices.clear()
				if score == best:
					choices.append({"cell": next, "guide": {"cell": path[next_index], "direction": direction}})
	return {} if choices.is_empty() else choices[rng.randi_range(0, choices.size() - 1)]


static func choose_close(options: Array, index: Dictionary, rng: RandomNumberGenerator) -> Vector2i:
	var best := 5
	var choices: Array = []
	for cell: Vector2i in options:
		var distance := distance_to_body(cell, index)
		if distance < best:
			best = distance
			choices.clear()
		if distance == best:
			choices.append(cell)
	return choices[rng.randi_range(0, choices.size() - 1)]
