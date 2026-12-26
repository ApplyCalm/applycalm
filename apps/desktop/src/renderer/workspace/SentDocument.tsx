import { Button, ContentText, CutText, FOCUS, Icon, PAGE_ICON } from "@applycalm/ui";
import { Check, Copy, Eye, EyeOff, FileText } from "lucide-react";
import {
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { isolated, kilobytes } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { KeepPlace } from "./feed-follow.ts";
import { useRunActions } from "./run-actions.ts";

interface FileInfo {
  readonly id: number;
  readonly name: string;
  readonly size: number;
}

function CopyText({ id, text }: { readonly id: number; readonly text: string }) {
  const { t } = useTranslation();
  const ask = useRunActions()?.documentText;
  const [state, setState] = useState<"idle" | "copying" | "copied" | "failed">("idle");
  const keep = useEffectEvent(useContext(KeepPlace));
  useLayoutEffect(() => {
    if (state !== "idle") keep("message");
  }, [state]);
  const copy = async () => {
    if (state === "copying") return;
    setState("copying");
    try {
      const copied = await ask?.(id, text);
      setState(copied === text ? "copied" : "failed");
    } catch {
      setState("failed");
    }
  };
  return (
    <div className="mt-2">
      <Button
        size="small"
        icon={state === "copied" ? Check : Copy}
        aria-disabled={state === "copying"}
        onClick={() => void copy()}
      >
        {state === "copied" ? t("pack.copied") : t("feed.copyDocument")}
      </Button>
      {state === "failed" ? (
        <p role="alert" className="mt-1 text-danger">
          {t("feed.copyDocumentFailed")}
        </p>
      ) : null}
    </div>
  );
}

type Preview = "opening" | "gone" | "failed" | { readonly text: string };

function DocumentText({ id, name, top }: Pick<FileInfo, "id" | "name"> & { readonly top: number }) {
  const { t } = useTranslation();
  const keep = useEffectEvent(useContext(KeepPlace));
  const ask = useRunActions()?.documentText;
  const [preview, setPreview] = useState<Preview>("opening");
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let open = true;
    async function read() {
      try {
        const text = await ask?.(id);
        if (open) setPreview(text === null ? "gone" : text === undefined ? "failed" : { text });
      } catch {
        if (open) setPreview("failed");
      }
    }
    void read();
    return () => {
      open = false;
    };
  }, [ask, id]);
  useLayoutEffect(() => {
    if (preview === "opening") return;
    keep("message");
    const feed = panel.current?.closest("[data-part=feed]");
    if (feed?.scrollTop === top) panel.current?.closest("li")?.scrollIntoView({ block: "nearest" });
  }, [preview, top]);
  return (
    <div ref={panel} className="border-t border-line px-3 py-2 text-small">
      {preview === "opening" ? (
        <p role="status">{t("feed.loadingDocument")}</p>
      ) : preview === "gone" ? (
        <p role="status">{t("feed.documentGone")}</p>
      ) : preview === "failed" ? (
        <p role="alert">{t("feed.documentUnread")}</p>
      ) : (
        <>
          <div
            role="region"
            aria-label={name}
            tabIndex={0}
            className={`max-h-40 overflow-y-auto overscroll-contain rounded-control ${FOCUS}`}
          >
            <ContentText
              data-part="document-text"
              className="whitespace-pre-wrap wrap-anywhere select-text [unicode-bidi:plaintext]"
            >
              {preview.text}
            </ContentText>
          </div>
          <CopyText id={id} text={preview.text} />
        </>
      )}
    </div>
  );
}

export function SentDocument({ id, name, size }: FileInfo) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [top, setTop] = useState<number | null>(null);
  const open = top !== null;
  const keep = useContext(KeepPlace);
  const panel = useId();
  const extension = /\.(pdf|docx|txt)$/iu.exec(name)?.[1]?.toUpperCase();
  const amount = kilobytes(Math.ceil(size / 1024), locale);
  return (
    <li className="min-w-0 scroll-my-2 rounded-card bg-sunken">
      <div className="relative flex min-w-0 items-center gap-2 rounded-card px-3 py-2 hover:bg-surface">
        <Icon icon={FileText} className={PAGE_ICON.pink} />
        <span className="min-w-0 flex-1">
          <CutText className="block text-small font-medium" text={name} title={name} />
          <span className="block text-meta text-ink-muted tabular-nums">
            {extension
              ? t("feed.fileSize", { extension: isolated(extension), size: isolated(amount) })
              : amount}
          </span>
        </span>
        <Icon icon={open ? EyeOff : Eye} className="text-ink-muted" />
        <button
          type="button"
          title={name}
          aria-label={open ? t("feed.hideDocument", { name }) : t("feed.previewDocument", { name })}
          aria-expanded={open}
          aria-controls={panel}
          onClick={(event) => {
            keep("message");
            const feed = event.currentTarget.closest("[data-part=feed]");
            setTop(open ? null : (feed?.scrollTop ?? 0));
          }}
          className={`absolute inset-0 size-full rounded-card ${FOCUS}`}
        />
      </div>
      <div id={panel}>{open ? <DocumentText id={id} name={name} top={top} /> : null}</div>
    </li>
  );
}
