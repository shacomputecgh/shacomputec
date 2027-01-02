import { DEVELOPER_INFO } from "../lib/developerInfo";
import { useStore } from "../lib/StoreContext";

/**
 * Developer credit line at the bottom of printed sheets and PDF files.
 * `embedded` means the footer sits inside a printable sheet, so the layout
 * footer stays hidden and the credit is not printed twice.
 * `always` shows it on screen too, for the on-screen preview of a report sheet.
 */
export default function DeveloperFooter({
  embedded = false,
  always = false,
}: {
  embedded?: boolean;
  always?: boolean;
}) {
  const { user } = useStore();
  // Developer contact and system details belong only to the developer account.
  if (user?.role !== "developer") return null;
  const className = [
    "print-footer",
    "no-translate",
    embedded ? "embedded-print-foot" : "",
    always ? "sheet-dev-foot" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={className}>
      <span><b>{DEVELOPER_INFO.product}</b> · {DEVELOPER_INFO.motto}</span>
      <span>Email: {DEVELOPER_INFO.email}</span>
      <span>Contact: {DEVELOPER_INFO.phone}</span>
      <span>System ID: {DEVELOPER_INFO.systemId}</span>
    </div>
  );
}
