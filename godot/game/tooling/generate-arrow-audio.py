import math,random,wave,struct
from pathlib import Path
rate=22050; duration=.35
for kind,brightness in [('short',1.0),('medium',.76),('long',.52)]:
 rng=random.Random(154); low=0.;slow=0.;samples=[]
 for i in range(round(rate*duration)):
  t=i/rate;u=t/duration
  noise=rng.uniform(-1,1)
  cutoff=(6500*(1-u)**1.3+450)*brightness
  a=1-math.exp(-2*math.pi*cutoff/rate)
  low+=a*(noise-low);slow+=.065*(low-slow)
  envelope=(1-math.exp(-u*45))*math.exp(-u*(5.5 if kind=='short' else 4.2))*(1-u)**.7
  v=(low-slow)*envelope
  samples.append(v)
 peak=max(map(abs,samples));pcm=b''.join(struct.pack('<h',round(v/peak*.32*32767)) for v in samples)
 with wave.open(str(Path(__file__).resolve().parents[1] / 'audio' / f'arrow_{kind}.wav'),'wb') as f:
  f.setparams((1,2,rate,0,'NONE','not compressed'));f.writeframes(pcm)
