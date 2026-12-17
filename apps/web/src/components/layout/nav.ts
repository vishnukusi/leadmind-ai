import {
  BarChart3,
  Brain,
  Building2,
  CalendarClock,
  LayoutDashboard,
  MessagesSquare,
  Settings,
  UserRoundCheck,
  Users,
} from "lucide-react";

export const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/leads", label: "Leads", icon: Users },
  { href: "/conversations", label: "Conversations", icon: MessagesSquare },
  { href: "/memory", label: "AI Memory", icon: Brain },
  { href: "/follow-ups", label: "Follow-ups", icon: CalendarClock },
  { href: "/properties", label: "Properties", icon: Building2 },
  { href: "/handoffs", label: "Handoffs", icon: UserRoundCheck },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export const isActive = (path: string, href: string) =>
  href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
