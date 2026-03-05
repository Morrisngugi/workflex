import React from "react";

interface DashboardMetricCardProps {
  title: string;
  value: string | number;
  icon: string;
  subtitle?: string;
  trend?: {
    direction: "up" | "down" | "neutral";
    percentage: number;
    label?: string;
  };
  accentColor?: "gold" | "blue" | "green" | "red" | "purple";
  onClick?: () => void;
}

const accentColorMap = {
  gold: {
    bg: "bg-gradient-to-br from-amber-50 to-yellow-50",
    border: "border-amber-200 hover:border-amber-300",
    text: "text-amber-600",
    accent: "bg-amber-100 text-amber-700",
  },
  blue: {
    bg: "bg-gradient-to-br from-blue-50 to-cyan-50",
    border: "border-blue-200 hover:border-blue-300",
    text: "text-blue-600",
    accent: "bg-blue-100 text-blue-700",
  },
  green: {
    bg: "bg-gradient-to-br from-emerald-50 to-green-50",
    border: "border-emerald-200 hover:border-emerald-300",
    text: "text-emerald-600",
    accent: "bg-emerald-100 text-emerald-700",
  },
  red: {
    bg: "bg-gradient-to-br from-red-50 to-rose-50",
    border: "border-red-200 hover:border-red-300",
    text: "text-red-600",
    accent: "bg-red-100 text-red-700",
  },
  purple: {
    bg: "bg-gradient-to-br from-purple-50 to-violet-50",
    border: "border-purple-200 hover:border-purple-300",
    text: "text-purple-600",
    accent: "bg-purple-100 text-purple-700",
  },
};

export default function DashboardMetricCard({
  title,
  value,
  icon,
  subtitle,
  trend,
  accentColor = "blue",
  onClick,
}: DashboardMetricCardProps) {
  const colors = accentColorMap[accentColor];
  const trendIcon =
    trend?.direction === "up"
      ? "↑"
      : trend?.direction === "down"
        ? "↓"
        : "→";
  const trendColor =
    trend?.direction === "up"
      ? "text-green-600"
      : trend?.direction === "down"
        ? "text-red-600"
        : "text-gray-600";

  return (
    <div
      onClick={onClick}
      className={`${colors.bg} ${colors.border} rounded-lg border shadow-sm hover:shadow-md transition-all duration-200 p-5 cursor-pointer group`}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1">
          <p className="text-xs font-medium text-gray-600 uppercase tracking-wide">
            {title}
          </p>
        </div>
        <span className="text-2xl opacity-30 group-hover:opacity-40 transition-opacity">
          {icon}
        </span>
      </div>

      <div className="mb-3">
        <p className={`text-3xl font-bold ${colors.text}`}>{value}</p>
      </div>

      <div className="flex items-center justify-between">
        <div>
          {subtitle && (
            <p className="text-xs text-gray-600">{subtitle}</p>
          )}
        </div>
        {trend && (
          <div className={`flex items-center gap-1 px-2 py-1 rounded ${colors.accent} text-xs font-semibold`}>
            <span className={trendColor}>{trendIcon}</span>
            <span>{trend.percentage}%</span>
          </div>
        )}
      </div>
    </div>
  );
}
