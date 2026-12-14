import CtaLink from "../ui/CtaLink";

/**
 * Outlined "Become our …" CTA used across the affiliate and partnership pages.
 * Defaults to the affiliate application form.
 */
export default function BecomeButton({
  to = "/affiliate_form",
  label = "Become Our Affiliate Partner",
  className = "",
  onClick,
  icon = true,
}) {
  return (
    <CtaLink
      to={to}
      variant="border"
      className={`become-affiliate-btn${className ? ` ${className}` : ""}`}
      onClick={onClick}
      aria-label={label}
      icon={icon}
    >
      {label}
    </CtaLink>
  );
}
