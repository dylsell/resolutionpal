import type { CSSProperties } from 'react';
import { objects, type ObjectId } from '@/lib/workshop';
export function Toy({ name }: { name: ObjectId }) {
  const n = objects.indexOf(name);
  return (
    <span
      aria-hidden="true"
      className={'toy toy-' + name}
      style={{ '--x': ((n % 4) * 100) / 3 + '%', '--y': Math.floor(n / 4) * 50 + '%' } as CSSProperties}
    />
  );
}

type Mood = 'listen' | 'think' | 'cheer' | 'win';
export function Pal({ mood = 'listen', pin }: { mood?: Mood; pin?: ObjectId }) {
  return (
    <span aria-hidden="true" className={'little-pal ' + mood}>
      {pin && (
        <span className="hat-pin">
          <Toy name={pin} />
        </span>
      )}
    </span>
  );
}

export function Shelf({ items, mood, pin }: { items: ObjectId[]; mood: Mood; pin?: ObjectId }) {
  return (
    <div className="shelf" aria-hidden="true">
      <div className="shelf-halo" />
      <Pal mood={mood} pin={pin} />
      {items.slice(-4).map((name, i) => (
        <span className={'on-desk object-' + i} key={name}>
          <Toy name={name} />
        </span>
      ))}
      <div className="desk-edge" />
    </div>
  );
}
