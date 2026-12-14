import { Link } from 'react-router-dom';
import { ArrowRightIcon } from './Icons';

/**
 * Design-system CTA button (`.btn_cta` + variant).
 * Renders a router <Link> for internal paths (`to`) or an <a> for external URLs (`href`).
 *
 * variant: 'primary' | 'border' | 'white'  -> .btn-primary / .btn-border / .btn-white
 */
export default function CtaLink({
  to,
  href,
  variant = 'primary',
  children,
  className = '',
  labelClassName = 'weight-bold',
  icon = true,
  external = true,
  ...rest
}) {
  const classes = `btn_cta btn-${variant} w-inline-block${className ? ` ${className}` : ''}`;
  const content = (
    <div className="btn_content">
      <div className={labelClassName}>{children}</div>
      {icon && <ArrowRightIcon />}
    </div>
  );

  if (to) {
    return <Link to={to} className={classes} {...rest}>{content}</Link>;
  }
  const externalProps = external ? { target: '_blank', rel: 'noopener noreferrer' } : {};
  return <a href={href} className={classes} {...externalProps} {...rest}>{content}</a>;
}
