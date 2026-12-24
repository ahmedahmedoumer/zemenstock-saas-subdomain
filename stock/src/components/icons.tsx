export function Icon({
  children,
  className = "h-6 w-6",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function DashboardIcon() {
  return (
    <Icon>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </Icon>
  );
}

export function ProductsIcon() {
  return (
    <Icon>
      <path d="M21 8l-9-5-9 5 9 5 9-5z" />
      <path d="M3 8v8l9 5 9-5V8" />
      <path d="M12 13v8" />
    </Icon>
  );
}

export function AdjustmentIcon() {
  return (
    <Icon>
      <path d="M4 7h16" />
      <path d="M4 12h10" />
      <path d="M4 17h7" />
      <circle cx="18" cy="16" r="3" />
    </Icon>
  );
}

export function QuotationsIcon() {
  return (
    <Icon>
      <path d="M7 3h8l4 4v14H7z" />
      <path d="M15 3v4h4" />
      <path d="M10 12h6" />
      <path d="M10 16h4" />
    </Icon>
  );
}

export function PurchasesIcon() {
  return (
    <Icon>
      <circle cx="9" cy="19" r="1.4" />
      <circle cx="17" cy="19" r="1.4" />
      <path d="M3 4h2l2.2 10.2a1 1 0 0 0 1 .8H18a1 1 0 0 0 1-.8L20 8H7" />
    </Icon>
  );
}

export function SalesIcon() {
  return (
    <Icon>
      <path d="M3 5.5h2.1l1.6 9.1a1 1 0 0 0 1 .8h9.7a1 1 0 0 0 1-.78L19.8 8H7.2" />
      <circle cx="9.2" cy="18.6" r="1.15" />
      <circle cx="16.4" cy="18.6" r="1.15" />
    </Icon>
  );
}

export function SalesReturnIcon() {
  return (
    <Icon>
      <path d="M4 12h15.2" />
      <path d="M13.5 6.8 19.2 12l-5.7 5.2" />
    </Icon>
  );
}

export function PurchasesReturnIcon() {
  return (
    <Icon>
      <path d="M20 12H4.8" />
      <path d="M10.5 6.8 4.8 12l5.7 5.2" />
    </Icon>
  );
}

export function CartIcon() {
  return (
    <Icon className="h-8 w-8">
      <circle cx="8" cy="19" r="1.3" />
      <circle cx="17" cy="19" r="1.3" />
      <path d="M3 5h2l1.6 9.2a1 1 0 0 0 1 .8h9.8a1 1 0 0 0 1-.75L20 8H7" />
    </Icon>
  );
}

export function CartPlusIcon() {
  return (
    <Icon className="h-8 w-8">
      <path d="M4 6h2l1.4 8h9.2l1.4-5H8" />
      <circle cx="9" cy="18.5" r="1.2" />
      <circle cx="16" cy="18.5" r="1.2" />
      <path d="M18 4v4" />
      <path d="M16 6h4" />
    </Icon>
  );
}

export function ReturnOutIcon() {
  return (
    <Icon className="h-8 w-8">
      <path d="M15 7l5 5-5 5" />
      <path d="M20 12H9" />
      <path d="M5 5v14" />
    </Icon>
  );
}

export function ReturnInIcon() {
  return (
    <Icon className="h-8 w-8">
      <path d="M9 7L4 12l5 5" />
      <path d="M4 12h11" />
      <path d="M19 5v14" />
    </Icon>
  );
}

export function ProfitIcon() {
  return (
    <Icon className="h-8 w-8">
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.2" />
    </Icon>
  );
}

export function TransferIcon() {
  return (
    <Icon>
      <path d="M4.6 12a7.4 7.4 0 1 0 1.7-4.8" />
      <path d="M4.4 4.8v4.1h4.1" />
    </Icon>
  );
}

export function ExpensesIcon() {
  return (
    <Icon>
      <rect x="3" y="6.5" width="18" height="12" rx="2" />
      <path d="M3 10.2h18" />
      <path d="M14.2 13.1h4.2a1 1 0 0 1 1 1v.6a1 1 0 0 1-1 1h-4.2a1.3 1.3 0 0 1 0-2.6z" />
    </Icon>
  );
}

export function PeopleIcon() {
  return (
    <Icon>
      <circle cx="7" cy="8.6" r="1.45" />
      <circle cx="12" cy="7.7" r="1.8" />
      <circle cx="17" cy="8.6" r="1.45" />
      <path d="M4.8 17.4c.45-1.7 1.5-2.6 2.5-2.6.8 0 1.5.5 1.9 1.3" />
      <path d="M9.1 17.8c.55-2.1 1.6-3.2 2.9-3.2s2.35 1.1 2.9 3.2" />
      <path d="M14.8 16.1c.4-.8 1.1-1.3 1.9-1.3 1 0 2.05 1 2.5 2.6" />
    </Icon>
  );
}

export function SettingsIcon() {
  return (
    <Icon>
      <rect x="4.5" y="3.5" width="15" height="17" rx="3.5" />
      <circle cx="12" cy="11" r="2" />
      <path d="M12 7.2v1.2M12 13.6V14.8M8.4 11h1.2M14.4 11h1.2M9.4 8.4l.9.9M13.7 12.7l.9.9M14.6 8.4l-.9.9M10.3 12.7l-.9.9" />
    </Icon>
  );
}

export function AccountingIcon() {
  return (
    <Icon>
      <path d="M4 10h16" />
      <path d="M6 10V7.5A2.5 2.5 0 0 1 8.5 5h7A2.5 2.5 0 0 1 18 7.5V10" />
      <path d="M5 10v7.5A1.5 1.5 0 0 0 6.5 19h11a1.5 1.5 0 0 0 1.5-1.5V10" />
      <path d="M12 13.2v3" />
    </Icon>
  );
}

export function PaymentIcon() {
  return (
    <Icon>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M3 10h18" />
      <path d="M7 14h4" />
    </Icon>
  );
}

export function StoreIcon() {
  return (
    <Icon>
      <path d="M4 10.5 12 4l8 6.5" />
      <path d="M6 9.8V20h12V9.8" />
      <path d="M10 20v-6h4v6" />
    </Icon>
  );
}

export function HrmIcon() {
  return (
    <Icon>
      <circle cx="9" cy="8" r="2.2" />
      <path d="M4.8 16.5c.5-2.2 2.2-3.3 4.2-3.3s3.7 1.1 4.2 3.3" />
      <circle cx="16.2" cy="9.2" r="3.2" />
      <path d="M16.2 7.6v1.8l1.2.8" />
    </Icon>
  );
}

export function SmsIcon() {
  return (
    <Icon>
      <path d="M5 6.5h14a2 2 0 0 1 2 2v6.2a2 2 0 0 1-2 2H9.2L5 20.2V8.5a2 2 0 0 1 2-2z" />
      <path d="M8.5 11h7" />
      <path d="M8.5 14h4.5" />
    </Icon>
  );
}

export function ReportsIcon() {
  return (
    <Icon>
      <path d="M4 19V5" />
      <path d="M4 19h16" />
      <path d="M8 15l3-4 3 2 4-6" />
    </Icon>
  );
}

export function ExpenseIcon() {
  return (
    <Icon className="h-8 w-8">
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18" />
      <path d="M8 6V4h8v2" />
    </Icon>
  );
}
