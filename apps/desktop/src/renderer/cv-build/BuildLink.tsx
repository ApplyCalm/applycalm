import { WandSparkles } from "lucide-react";
import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { useFrameData } from "../frame/frame-data.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { PageLink, type PageLinkProps } from "../workspace/PageLink.tsx";
import { buildFrom } from "./build-route.ts";

/**
 * Opens the page on which the agent builds a CV with the person, from any page that lacks one. It
 * leads on to the CV that is begun, and stays away while the import holds the person's own files.
 */
export function BuildLink(props: Pick<PageLinkProps, "kind" | "size">) {
  const { t } = useTranslation();
  const address = useContext(PageAddressContext);
  const { cvImport } = useFrameData();
  if (cvImport === "reading" || cvImport === "waits") return null;
  return (
    <PageLink
      icon={WandSparkles}
      size="usual"
      {...props}
      to={buildFrom(address.current())}
      words={cvImport ? t("cvBuild.elsewhereOpen") : t("cvBuild.build")}
    />
  );
}
