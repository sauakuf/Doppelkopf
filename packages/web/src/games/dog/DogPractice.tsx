/** Das Tutorial für Dog am normalen Tisch. Es wird nicht gespeichert, die eigene Partie bleibt, wie sie war. */
import { useState } from 'react';
import { Select } from '../../components/Field';
import { PracticeEnd } from '../PracticeParts';
import { DogBoard } from './DogBoard';
import { LESSONS, PRACTICE_END, startLesson, tryLesson } from './practice';

export function DogPractice({ onExit }: { onExit: () => void }) {
  const [at, setAt] = useState({ lesson: 0, run: 0, ...startLesson(LESSONS[0]!) });
  const lesson = LESSONS[at.lesson]!;
  const go = (i: number) => setAt({ lesson: i, run: at.run + 1, ...startLesson(LESSONS[i]!, at.run + 1) });
  const text = { open: lesson.task, right: lesson.right, wrong: lesson.wrong }[at.result];
  return (
    <DogBoard
      s={at.s}
      me={0}
      tips={false}
      paused
      act={(a) => setAt({ ...at, ...tryLesson(lesson, at, a) })}
      practice={{
        cards: at.result === 'open' ? lesson.cards : [],
        done: at.result !== 'open',
        hint: (
          <div className={`hint dog-lesson ${at.result}`}>
            <Select aria-label="Lektion" value={at.lesson} options={LESSONS.map((l, i) => [i, `${i + 1} von ${LESSONS.length}: ${l.title}`])} onChange={go} />
            <p role="status">
              {at.result !== 'open' && <b>{at.result === 'right' ? 'Richtig! ' : 'Nicht ganz. '}</b>}
              {text}
            </p>
            {at.result !== 'open' && (
              <button key={at.result} className="primary" autoFocus onClick={() => go(at.result === 'right' ? at.lesson + 1 : at.lesson)}>
                {at.result === 'right' ? 'Weiter' : 'Noch einmal'}
              </button>
            )}
          </div>
        ),
      }}
      end={<PracticeEnd texts={PRACTICE_END} onExit={onExit} onAgain={() => go(0)} />}
    />
  );
}
