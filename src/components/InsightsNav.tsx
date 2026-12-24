import { NavLink } from "react-router-dom";

const LINKS: { to: string; label: string }[] = [
  { to: "/insights", label: "AI Insights" },
  { to: "/analytics", label: "School Analytics" },
  { to: "/compare", label: "Student Comparison" },
  { to: "/yoy", label: "Year-over-Year" },
  { to: "/terms", label: "Term Comparison" },
  { to: "/predictive", label: "Predictive Analytics" },
  { to: "/subject-performance", label: "Subject Performance" },
];

/** One shared menu for every Insights & Analytics page. */
export default function InsightsNav() {
  return (
    <nav className="insights-nav no-print" aria-label="Insights and Analytics pages">
      {LINKS.map((link) => (
        <NavLink key={link.to} to={link.to} className={({ isActive }) => (isActive ? "is-active" : undefined)}>
          {link.label}
        </NavLink>
      ))}
    </nav>
  );
}
