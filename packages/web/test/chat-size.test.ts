import { describe, expect, it } from 'vitest';
import { dragSize, parseChatSize } from '../src/chat-size';

describe('Chatgröße', () => {
  it('wächst, wenn die obere linke Ecke nach links oben gezogen wird', () => {
    expect(dragSize({ w: 270, h: 250 }, -100, -60)).toEqual({ w: 370, h: 310 });
    expect(dragSize({ w: 370, h: 310 }, 50, 20)).toEqual({ w: 320, h: 290 });
    expect(dragSize({ w: 270, h: 250 }, 900, 900)).toEqual({ w: 1, h: 1 });
  });

  it('nimmt nur brauchbare gespeicherte Werte', () => {
    expect(parseChatSize('{"w":400,"h":300}')).toEqual({ w: 400, h: 300 });
    for (const bad of [null, '', 'x', '{}', '{"w":"400","h":300}', '{"w":-1,"h":300}', '{"w":400}']) expect(parseChatSize(bad)).toBeNull();
  });
});
