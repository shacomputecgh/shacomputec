import { useMemo, useState } from "react";
import { SchoolLanding } from "../components/SchoolLanding";
import { useStore } from "../lib/StoreContext";
import { readPortalLevel } from "../lib/level";
import { buildPublicSite, slugify } from "../lib/website";
import type { SchoolLevel } from "../lib/website";

/**
 * The SkulFlow landing page. Visitors choose SkulFlow, choose their level
 * (Basic School or Senior High School), then see the landing page. The chosen
 * level also opens that level's management system after sign in.
 */
export default function Landing() {
  const { db, setPortalLevel } = useStore();
  const site = useMemo(() => buildPublicSite(db), [db]);
  const [level, setLevel] = useState<SchoolLevel>(() => readPortalLevel() ?? site.level);

  function choose(next: SchoolLevel) {
    setLevel(next);
    setPortalLevel(next);
  }

  return (
    <SchoolLanding
      site={site}
      level={level}
      chooser={{ value: level, onChange: choose }}
      portalHref="/login"
      admissionsHref={`/admissions/${slugify(site.website.slug)}`}
      homeHref="/"
    />
  );
}
