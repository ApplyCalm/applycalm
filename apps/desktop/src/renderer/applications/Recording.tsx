// The recording of the application's tab, played back in its record (DESIGN.md, The record of an
// application). The record says nothing of recordings while the application has none.
import { ChevronLeft, ChevronRight, Pause, Play, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ConfirmDialog, IconButton, Slider } from "@applycalm/ui";
import type { RecordedPicture } from "../../shared/recording-calls.ts";
import { count, dayAndSecond, type Locale } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { ReadFailed } from "../ReadFailed.tsx";
import { placeOf, withKnown } from "./recording-place.ts";
import { Section } from "./Section.tsx";

/** Where the record reads the recordings. A caller keeps it the same object. */
export interface RecordingCalls {
  readonly list: (application: string) => Promise<readonly RecordedPicture[]>;
  readonly picture: (application: string, at: RecordedPicture) => Promise<string | null>;
  readonly remove: (application: string) => Promise<void>;
  /** Hears that pictures of `application` came or went. */
  readonly onChanged: (application: string, changed: () => void) => () => void;
}

/** How long each picture stays while the recording plays. */
const EACH_MS = 700;

interface Shown {
  readonly of: RecordedPicture;
  /** Null once the picture is gone, as after its days. */
  readonly address: string | null;
}

/** The picture `wanted`, or the one before it until its bytes came. */
function useShown(wanted: RecordedPicture, read: (at: RecordedPicture) => Promise<string | null>) {
  const [shown, setShown] = useState<Shown>();
  useEffect(() => {
    let live = true;
    const load = async () => {
      const address = await read(wanted).catch((error) => {
        // The player says that this picture could not be shown. The cause goes to the console.
        console.error(error);
        return null;
      });
      if (live) setShown({ of: wanted, address });
    };
    void load();
    return () => {
      live = false;
    };
  }, [wanted, read]);
  return shown;
}

type Pictures = readonly [RecordedPicture, ...RecordedPicture[]];
const hasAny = (pictures: readonly RecordedPicture[]): pictures is Pictures => pictures.length > 0;

/**
 * The picture on show and whether the recording plays, which ends at the last one. It goes by the
 * picture and not its number, as old ones go and new ones come meanwhile.
 */
function usePlace(pictures: Pictures) {
  const last = pictures.length - 1;
  const [on, setOn] = useState<RecordedPicture>();
  const [playing, setPlaying] = useState(false);
  const at = placeOf(pictures, on);
  return {
    at,
    playing,
    /** The person moves there, so it plays no more. */
    goTo: (place: number) => {
      setPlaying(false);
      setOn(pictures[Math.min(Math.max(place, 0), last)]);
    },
    toggle: () => {
      if (!playing && at === last) setOn(pictures[0]);
      setPlaying(!playing);
    },
    next: useCallback(() => {
      if (at < last) setOn(pictures[at + 1]);
      if (at + 1 >= last) setPlaying(false);
    }, [at, last, pictures]),
  };
}

const timeOf = ({ at }: RecordedPicture, locale: Locale) =>
  dayAndSecond(new Date(at), new Date(), locale);

/** The picture on show, whole in its frame, or that it can't be shown. */
function Screen({ shown }: { readonly shown: Shown | undefined }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <div className="relative grid aspect-4/3 place-items-center overflow-hidden rounded-card border border-line bg-sunken">
      {shown === undefined ? null : shown.address === null ? (
        <p className="px-4 text-small text-ink-muted">{t("recording.gone")}</p>
      ) : (
        <img
          src={shown.address}
          alt={t("recording.picture", { time: timeOf(shown.of, locale) })}
          className="absolute inset-0 size-full object-contain"
        />
      )}
    </div>
  );
}

interface PlayerProps {
  readonly pictures: Pictures;
  readonly read: (at: RecordedPicture) => Promise<string | null>;
}

function Player({ pictures, read }: PlayerProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const last = pictures.length - 1;
  const { at, playing, goTo, toggle, next } = usePlace(pictures);
  const wanted = pictures[at] ?? pictures[0];
  const shown = useShown(wanted, read);
  // The next one waits until this one is there, so a slow disk skips none.
  useEffect(() => {
    if (!playing || shown?.of !== wanted) return undefined;
    const wait = setTimeout(next, EACH_MS);
    return () => clearTimeout(wait);
  }, [playing, shown, wanted, next]);
  const place = t("recording.place", { at: count(at + 1, locale), of: count(last + 1, locale) });
  const time = timeOf(wanted, locale);
  return (
    <>
      <Screen shown={shown} />
      <div className="-ms-2 flex items-center gap-1">
        <IconButton
          icon={playing ? Pause : Play}
          name={playing ? t("recording.pause") : t("recording.play")}
          disabled={last === 0}
          onClick={toggle}
        />
        <IconButton
          icon={ChevronLeft}
          pointing
          name={t("recording.previous")}
          disabled={at === 0}
          onClick={() => goTo(at - 1)}
        />
        <IconButton
          icon={ChevronRight}
          pointing
          name={t("recording.next")}
          disabled={at === last}
          onClick={() => goTo(at + 1)}
        />
        <Slider
          label={t("recording.slider")}
          value={at}
          max={last}
          said={`${place}, ${time}`}
          onChange={goTo}
        />
      </div>
      <p className="flex flex-wrap justify-between gap-x-3 text-small text-ink-muted tabular-nums">
        <span>{time}</span>
        <span data-part="recording-place">{place}</span>
      </p>
    </>
  );
}

interface RecordingProps {
  readonly application: string;
  readonly calls: RecordingCalls;
}

/** The pictures kept of the application, and what went wrong with them last. */
function useRecording({ application, calls }: RecordingProps) {
  const [pictures, setPictures] = useState<readonly RecordedPicture[]>([]);
  const [trouble, setTrouble] = useState<"read" | "remove">();
  const [deletes, setDeletes] = useState(0);
  // A list asked for before the latest one, or before a delete, is an old one once it comes.
  const latest = useRef(0);
  const begins = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    return () => mine === latest.current;
  }, []);
  const again = useRef<() => Promise<void>>(undefined);
  useEffect(() => {
    const load = async () => {
      const leads = begins();
      try {
        const listed = await calls.list(application);
        if (!leads()) return;
        setPictures((known) => withKnown(known, listed));
        setTrouble((was) => (was === "read" ? undefined : was));
      } catch (error) {
        console.error(error);
        if (leads()) setTrouble("read");
      }
    };
    again.current = load;
    void load();
    const stop = calls.onChanged(application, () => void load());
    return () => {
      begins();
      stop();
    };
  }, [application, calls, begins]);
  const read = useCallback(
    (at: RecordedPicture) => calls.picture(application, at),
    [application, calls],
  );
  const remove = async () => {
    setTrouble(undefined);
    try {
      await calls.remove(application);
      begins();
      setPictures([]);
      setDeletes((many) => many + 1);
    } catch (error) {
      console.error(error);
      setTrouble("remove");
    }
  };
  return { pictures, trouble, deletes, read, remove, load: async () => again.current?.() };
}

function DeleteRecording({ onDelete }: { readonly onDelete: () => void }) {
  const { t } = useTranslation();
  const [asked, setAsked] = useState(false);
  return (
    <>
      <Button
        size="small"
        kind="remove"
        icon={Trash2}
        aria-haspopup="dialog"
        className="self-start"
        onClick={() => setAsked(true)}
      >
        {t("recording.delete")}
      </Button>
      <ConfirmDialog
        open={asked}
        onOpenChange={setAsked}
        title={t("recording.deleteTitle")}
        confirm={t("commands.delete")}
        cancel={t("commands.cancel")}
        onConfirm={() => {
          setAsked(false);
          onDelete();
        }}
      >
        <p>{t("recording.deleteWhat")}</p>
      </ConfirmDialog>
    </>
  );
}

export function Recording(props: RecordingProps) {
  const { t } = useTranslation();
  const { pictures, trouble, deletes, read, remove, load } = useRecording(props);
  const title = useRef<HTMLHeadingElement>(null);
  // The keyboard goes on from the title, as the button it was on goes with the recording.
  useEffect(() => {
    if (deletes > 0) title.current?.focus();
  }, [deletes]);
  const some = hasAny(pictures);
  if (!some && trouble === undefined && deletes === 0) return null;
  return (
    <Section title={t("recording.title")} titleRef={title}>
      {deletes > 0 && !some ? (
        <p role="status" className="text-small text-ink-muted">
          {t("recording.deleted")}
        </p>
      ) : null}
      {!some ? null : (
        <>
          <Player pictures={pictures} read={read} />
          <p className="text-small text-ink-muted">{t("recording.about")}</p>
          <DeleteRecording onDelete={() => void remove()} />
        </>
      )}
      {trouble === "read" ? (
        <ReadFailed small words={t("recording.readFailed")} again={load} />
      ) : null}
      {trouble === "remove" ? (
        <p role="alert" className="text-small text-danger">
          {t("recording.deleteFailed")}
        </p>
      ) : null}
    </Section>
  );
}
