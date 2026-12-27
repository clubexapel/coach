import { expect, test } from 'bun:test';
import { parseSide, PlayerTracker, squareAt } from '../lib/player.ts';

test('rotation changes the square under the cursor, not who owns the pieces', () => {
  expect(squareAt(0,0,false)).toBe('a8');
  expect(squareAt(0,0,true)).toBe('h1');
  expect(squareAt(0.5625,0.8125,false)).toBe('e2');
  expect(squareAt(0.4375,0.1875,true)).toBe('e2');
  expect(squareAt(1,0,false)).toBeUndefined();
  expect(squareAt(-0.1,0,true)).toBeUndefined();
});

test('a matching gesture identifies the player, a random click does not', () => {
  const player = new PlayerTracker();
  player.touch('g1', 1);
  expect(player.confirm('white','e2e4',undefined,false,2).role).toBe('neutral');
  player.touch('c7', 10);
  player.touch('c5', 20);
  expect(player.confirm('black','c7c5',undefined,true,30)).toEqual({ role: 'self', useName: true });
  expect(player.confirm('white','g1f3',undefined,true,40)).toEqual({ role: 'opponent', useName: false });
  expect(player.confirm('black','d7d6',undefined,true,60)).toEqual({ role: 'self', useName: false });
});

test('manual and site assignments beat gesture inference; two-sided practice stays neutral', () => {
  const player = new PlayerTracker();
  player.touch('a7',10);
  player.touch('a8',20);
  expect(player.confirm('white','a7a8q','black',true,30)).toEqual({ role: 'opponent', useName: false });
  expect(player.current()).toBe('white');
  player.manual = 'white';
  expect(player.current('black')).toBe('white');
  player.manual = undefined;
  player.touch('b7',40);
  player.touch('b5',50);
  expect(player.confirm('black','b7b5',undefined,false,60).role).toBe('neutral');
  expect(player.current('black')).toBe('black');
  expect(parseSide('turn-white')).toBeUndefined();
});

test('do not spend the name on an opponent or while muted', () => {
  const player = new PlayerTracker();
  expect(player.confirm('black','c7c5','white',true,100).useName).toBe(false);
  expect(player.confirm('white','e2e4','white',false,110).useName).toBe(false);
  expect(player.confirm('white','g1f3','white',true,120).useName).toBe(true);
  expect(player.confirm('white','b1c3','white',true,140).useName).toBe(false);
});

test('a scan reset clears stale color evidence without repeating the greeting', () => {
  const tracker = new PlayerTracker();
  tracker.touch('g1',0);
  tracker.touch('f3',50);
  expect(tracker.confirm('white','g1f3',undefined,true,100).useName).toBe(true);
  tracker.resetPosition();
  expect(tracker.current()).toBeUndefined();
  expect(tracker.confirm('black','e7e5','black',true,200).useName).toBe(false);
});
