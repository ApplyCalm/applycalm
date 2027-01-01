// What the fingers on the picture do: a tap, a drag that scrolls the page and goes on at its pace,
// and a pinch, which moves nothing in the page. The clock is the test's own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Finger, Fingers } from "../../../src/phone-side/live/fingers.ts";
import { type Point, WHOLE } from "../../../src/phone-side/live/lie.ts";
import { TestClock } from "../test-clock.ts";

const ROOM = { width: 400, height: 600 };
const PAGE = { number: 1, tab: 5, document: 1, width: 400, height: 600 };
/** The same page as the computer lays it out, shown at half its size. */
const WIDE = { ...PAGE, width: 800, height: 1200 };

const finger = (x: number, y: number, id = 1): Finger => ({ id, x, y });

function fingersOn(page = PAGE) {
  const clock = new TestClock();
  const at = { now: 0 };
  const taps: { readonly picture: number; readonly place: Point }[] = [];
  const scrolls: { readonly place: Point; readonly by: Point }[] = [];
  const fingers = new Fingers(
    { clock, now: () => at.now },
    {
      tap: ({ number }, place) => taps.push({ picture: number, place }),
      scroll: (_picture, place, by) => scrolls.push({ place, by }),
    },
  );
  fingers.sized(ROOM);
  fingers.shows(page);
  /** One finger goes through `points`, ten milliseconds apart, and stays for the test to lift. */
  const goes = (...points: readonly Point[]) => {
    for (const [step, { x, y }] of points.entries()) fingers.touches([finger(x, y)], step * 10);
    return points.length * 10;
  };
  const far = () => scrolls.reduce((all, { by }) => all + by.y, 0);
  return { fingers, taps, scrolls, goes, far, clock, at };
}

void test("a finger that lifts where it landed taps there, on the picture it landed on", () => {
  const { fingers, taps, scrolls } = fingersOn(WIDE);
  fingers.touches([finger(100, 50)], 0);
  // The next picture came while the finger was down. The person aimed at the one before.
  fingers.shows({ ...WIDE, number: 2 });
  fingers.touches([finger(105, 53)], 40);
  fingers.touches([], 60);
  assert.deepEqual(taps, [{ picture: 1, place: { x: 200, y: 100 } }]);
  assert.deepEqual(scrolls, []);
});

void test("a finger that moved over eight pixels scrolls and never taps, also back at its start", () => {
  const { fingers, taps, scrolls, goes } = fingersOn(WIDE);
  const over = goes({ x: 100, y: 300 }, { x: 100, y: 290 }, { x: 100, y: 270 }, { x: 100, y: 300 });
  fingers.touches([], over + 200);
  assert.deepEqual(taps, []);
  // The page follows the finger from where it landed, in the page's own pixels.
  assert.deepEqual(scrolls, [
    { place: { x: 200, y: 600 }, by: { x: 0, y: 20 } },
    { place: { x: 200, y: 600 }, by: { x: 0, y: 40 } },
    { place: { x: 200, y: 600 }, by: { x: 0, y: -60 } },
  ]);
});

void test("the page goes on at the pace the finger had and comes to rest", () => {
  const { fingers, goes, far, clock, at } = fingersOn();
  // One pixel a millisecond, upwards.
  fingers.touches([], goes({ x: 9, y: 300 }, { x: 9, y: 290 }, { x: 9, y: 280 }, { x: 9, y: 270 }));
  assert.equal(far(), 30);
  let steps = 0;
  for (; clock.waiting.length > 0; steps += 1) {
    at.now += 16;
    clock.pass();
  }
  assert.ok(steps > 60 && steps < 200, String(steps));
  assert.ok(far() > 430 && far() < 530, String(far()));
});

void test("a finger that rested before it lifted leaves the page where it is", () => {
  const { fingers, goes, clock } = fingersOn();
  goes({ x: 9, y: 300 }, { x: 9, y: 250 });
  fingers.touches([], 400);
  assert.equal(clock.waiting.length, 0);
});

void test("a touch stops a page that still moves, and presses nothing on it", () => {
  const { fingers, taps, goes, clock } = fingersOn();
  fingers.touches([], goes({ x: 9, y: 300 }, { x: 9, y: 280 }, { x: 9, y: 260 }));
  assert.equal(clock.waiting.length, 1);
  fingers.touches([finger(200, 200)], 100);
  assert.equal(clock.waiting.length, 0);
  fingers.touches([], 130);
  assert.deepEqual(taps, []);
  fingers.touches([finger(200, 200)], 900);
  fingers.touches([], 930);
  assert.equal(taps.length, 1);
});

void test("two fingers zoom the picture alone, and a tap then lands under the finger", () => {
  const { fingers, taps, scrolls } = fingersOn();
  fingers.touches([finger(390, 580)], 0);
  fingers.touches([finger(390, 580), finger(350, 580, 2)], 10);
  fingers.touches([finger(390, 580), finger(310, 580, 2)], 20);
  // One finger stays behind, and neither taps nor scrolls.
  fingers.touches([finger(390, 580)], 30);
  fingers.touches([finger(390, 400)], 40);
  fingers.touches([], 50);
  assert.deepEqual([taps, scrolls], [[], []]);
  assert.deepEqual(fingers.lie(), { zoom: 2, x: -390, y: -580 });
  fingers.touches([finger(399, 599)], 500);
  fingers.touches([], 510);
  assert.deepEqual(taps, [{ picture: 1, place: { x: 394, y: 589 } }]);
});

void test("a finger on a picture zoomed in moves it to its edge first, and then the page", () => {
  const { fingers, scrolls } = fingersOn();
  fingers.touches([finger(0, 0), finger(100, 0, 2)], 0);
  fingers.touches([finger(0, 0), finger(200, 0, 2)], 10);
  fingers.touches([], 20);
  assert.equal(fingers.lie().zoom, 2);
  const heard: number[] = [];
  const stop = fingers.listen(() => heard.push(fingers.lie().y));
  fingers.touches([finger(200, 590)], 500);
  fingers.touches([finger(200, 10)], 510);
  assert.deepEqual([fingers.lie().y, scrolls], [-580, []]);
  fingers.touches([finger(200, -50)], 520);
  assert.equal(fingers.lie().y, -600);
  // Twenty of the sixty were the picture's. The rest is the page's, at twice its size.
  assert.deepEqual(
    scrolls.map(({ by }) => by),
    [{ x: 0, y: 20 }],
  );
  stop();
  assert.deepEqual(heard, [-580, -600]);
});

void test("another page, tab or width shows whole again, and the next picture of a page does not", () => {
  const { fingers } = fingersOn();
  const zooms = () => {
    fingers.touches([finger(0, 0), finger(100, 0, 2)], 0);
    fingers.touches([finger(0, 0), finger(200, 0, 2)], 10);
    fingers.touches([], 20);
    assert.equal(fingers.lie().zoom, 2);
  };
  zooms();
  // The keyboard makes the room lower.
  fingers.shows({ ...PAGE, number: 2, height: 300 });
  assert.equal(fingers.lie().zoom, 2);
  for (const other of [{ document: 2 }, { tab: 6 }, { width: 390 }]) {
    fingers.shows({ ...PAGE, ...other });
    assert.equal(fingers.lie().zoom, 1);
    fingers.shows(PAGE);
    zooms();
  }
});

void test("a page that opened ends the movement of the one before", () => {
  const { fingers, goes, clock } = fingersOn();
  fingers.touches([], goes({ x: 9, y: 300 }, { x: 9, y: 280 }, { x: 9, y: 260 }));
  fingers.shows({ ...PAGE, number: 2 });
  assert.equal(clock.waiting.length, 1);
  fingers.shows({ ...PAGE, number: 3, document: 2 });
  assert.equal(clock.waiting.length, 0);
});

void test("touches the phone took for itself do nothing, and neither does one with no picture", () => {
  const { fingers, taps, clock } = fingersOn();
  fingers.touches([finger(50, 50)], 0);
  fingers.cancel();
  fingers.touches([], 10);
  fingers.shows(undefined);
  fingers.touches([finger(50, 50)], 20);
  fingers.touches([], 30);
  fingers.touches([finger(50, 50)], 40);
  fingers.touches([finger(50, 90)], 50);
  fingers.touches([], 60);
  assert.deepEqual([taps, clock.waiting], [[], []]);
});

void test("the zoom button goes twice as close to the middle of the page, and back to all of it", () => {
  const { fingers, taps, scrolls } = fingersOn();
  let told = 0;
  fingers.listen(() => (told += 1));
  fingers.zooms();
  assert.deepEqual(fingers.lie(), { zoom: 2, x: -200, y: -300 });
  // A tap still lands under the finger.
  fingers.touches([finger(10, 10)], 0);
  fingers.touches([], 10);
  assert.deepEqual(taps[0]?.place, { x: 105, y: 155 });
  fingers.zooms();
  assert.deepEqual(fingers.lie(), WHOLE);
  // From any other size it goes back too.
  fingers.touches([finger(0, 0), finger(100, 0, 2)], 20);
  fingers.touches([finger(0, 0), finger(150, 0, 2)], 30);
  fingers.touches([], 40);
  assert.equal(fingers.lie().zoom, 1.5);
  fingers.zooms();
  assert.deepEqual([fingers.lie(), told, scrolls.length], [WHOLE, 4, 0]);
  fingers.shows(undefined);
  fingers.zooms();
  assert.deepEqual(fingers.lie(), WHOLE);
});

void test("the zoom button goes to the field the person types in", () => {
  const { fingers } = fingersOn();
  fingers.keeps({ x: 300, y: 200 });
  fingers.zooms();
  // The field lies in the middle.
  assert.deepEqual(fingers.lie(), { zoom: 2, x: -400, y: -100 });
  fingers.zooms();
  assert.deepEqual(fingers.lie(), WHOLE);
});

void test("a field stays in view as the keyboard takes its room, until the person moves the picture", () => {
  const { fingers } = fingersOn();
  const low = { width: 400, height: 300 };
  fingers.keeps({ x: 50, y: 500 });
  assert.equal(fingers.lie().y, 0);
  fingers.sized(low);
  // The picture ends at the keyboard, and the field lies 200 down.
  assert.equal(fingers.lie().y, -300);
  fingers.sized(ROOM);
  assert.equal(fingers.lie().y, 0);
  // One that is well in view already moves nothing.
  fingers.keeps({ x: 50, y: 100 });
  fingers.sized(low);
  assert.equal(fingers.lie().y, 0);
  fingers.touches([finger(50, 200)], 0);
  fingers.touches([finger(50, 100)], 10);
  fingers.touches([], 200);
  assert.equal(fingers.lie().y, -100);
  fingers.sized({ ...low, height: 280 });
  assert.equal(fingers.lie().y, -100);
});

void test("a wheel scrolls the page under the pointer, and a page that went on by itself stops", () => {
  const { fingers, taps, scrolls, goes, clock } = fingersOn(WIDE);
  fingers.wheel({ x: 100, y: 50 }, { x: 0, y: 30 });
  assert.deepEqual(scrolls, [{ place: { x: 200, y: 100 }, by: { x: 0, y: 60 } }]);
  fingers.touches([], goes({ x: 9, y: 300 }, { x: 9, y: 290 }, { x: 9, y: 280 }));
  assert.equal(clock.waiting.length, 1);
  fingers.wheel({ x: 100, y: 50 }, { x: 10, y: -5 });
  assert.deepEqual(clock.waiting, []);
  assert.deepEqual(scrolls.at(-1)?.by, { x: 20, y: -10 });
  // Nothing lies beside the picture, and without one there is nothing to scroll.
  fingers.wheel({ x: 500, y: 50 }, { x: 0, y: 30 });
  fingers.shows(undefined);
  fingers.wheel({ x: 100, y: 50 }, { x: 0, y: 30 });
  assert.deepEqual([scrolls.length, taps], [4, []]);
});

void test("a wheel moves a picture that is higher than its room, and then the page", () => {
  const { fingers, scrolls } = fingersOn({ ...PAGE, height: 700 });
  fingers.wheel({ x: 100, y: 50 }, { x: 0, y: 130 });
  assert.deepEqual([fingers.lie().y, scrolls.at(-1)?.by.y], [-100, 30]);
});
