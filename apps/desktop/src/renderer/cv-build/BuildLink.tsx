import { WandSparkles } from "lucide-react";
import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { PageAddressContext } from "../frame/page-address.ts";
import { PageLink, type PageLinkProps } from "../workspace/PageLink.tsx";
import { buildFrom } from "./build-route.ts";

/** Opens the page on which the agent builds a CV with the person, from any page that lacks one. */
export function BuildLink(props: Pick<PageLinkProps, "kind" | "size">) {
  const { t } = useTranslation();
  const address = useContext(PageAddressContext);
  return (
    <PageLink
      icon={WandSparkles}
      size="usual"
      {...props}
      to={buildFrom(address.current())}
      words={t("cvBuild.build")}
    />
  );
}
