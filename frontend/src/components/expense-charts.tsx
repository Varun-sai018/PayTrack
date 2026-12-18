import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";

import { NativeSelect } from "@/components/field";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { ExpenseTrend, MonthlyExpenseSummary } from "@/lib/api";
import { categoryLabel, formatINR, formatMonthLabel, type Category } from "@/lib/paytrack";
import { cn } from "@/lib/utils";

const CATEGORY_CHART_COLOR: Record<string, string> = {
  FOOD: "var(--chart-3)",
  TRANSPORT: "var(--chart-2)",
  HOUSING: "var(--chart-5)",
  ENTERTAINMENT: "var(--chart-4)",
  UTILITIES: "var(--chart-1)",
  HEALTHCARE: "var(--chart-6)",
  SHOPPING: "var(--chart-4)",
  EDUCATION: "var(--chart-2)",
  OTHER: "var(--subtle-foreground)",
};

const chartConfig: ChartConfig = {
  total: { label: "Spent", color: "var(--chart-2)" },
  FOOD: { label: "Food", color: "var(--chart-3)" },
  TRANSPORT: { label: "Travel", color: "var(--chart-2)" },
  HOUSING: { label: "Housing", color: "var(--chart-5)" },
  ENTERTAINMENT: { label: "Entertainment", color: "var(--chart-4)" },
  UTILITIES: { label: "Bills & Recharges", color: "var(--chart-1)" },
  HEALTHCARE: { label: "Health", color: "var(--chart-6)" },
  SHOPPING: { label: "Shopping", color: "var(--chart-4)" },
  EDUCATION: { label: "Education", color: "var(--chart-2)" },
  OTHER: { label: "Others", color: "var(--subtle-foreground)" },
};

function formatCompactInr(val: number): string {
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`;
  return `₹${val}`;
}

export function ExpenseCharts({
  monthly,
  trend,
  selectedMonth,
  onSelectMonth,
  activeCategory,
  onSelectCategory,
}: {
  monthly: MonthlyExpenseSummary;
  trend: ExpenseTrend;
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
  activeCategory: "" | Category;
  onSelectCategory: (cat: "" | Category) => void;
}) {
  const donutData = Object.entries(monthly.byCategory)
    .map(([cat, info]) => ({
      category: cat as Category,
      label: categoryLabel(cat),
      value: Number(info.amount),
      percent: Number(info.percent),
      fill: CATEGORY_CHART_COLOR[cat] ?? "var(--subtle-foreground)",
    }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);

  const trendData = trend.trends.map((item) => ({
    month: item.month,
    shortLabel: formatMonthLabel(item.month),
    fullLabel: formatMonthLabel(item.month, true),
    total: Number(item.total),
  }));

  const monthOptions = trendData.length > 0 ? trendData.map((t) => t.month) : [selectedMonth];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card className="min-w-0">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <div>
            <CardTitle>Category breakdown</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              {formatMonthLabel(monthly.month, true)} · <span className="num font-medium text-foreground">{formatINR(monthly.total)}</span>
            </p>
          </div>
          <NativeSelect
            aria-label="Analytics month"
            value={selectedMonth}
            onChange={(e) => onSelectMonth(e.target.value)}
            className="h-9 w-auto min-w-[130px] rounded-full px-3 text-xs font-medium"
          >
            {[...monthOptions].reverse().map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m, true)}
              </option>
            ))}
          </NativeSelect>
        </CardHeader>

        {donutData.length === 0 ? (
          <div className="flex h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-border text-center text-sm text-muted-foreground">
            <p>No spending recorded in {formatMonthLabel(monthly.month, true)}.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[200px_1fr]">
            <ChartContainer config={chartConfig} className="mx-auto h-[210px] w-[200px] aspect-auto">
              <PieChart>
                <ChartTooltip
                  cursor={false}
                  content={
                    <ChartTooltipContent
                      hideLabel
                      formatter={(val, name) => (
                        <div className="flex min-w-[130px] items-center justify-between gap-3">
                          <span className="text-muted-foreground">{String(name)}</span>
                          <span className="num font-semibold text-foreground">{formatINR(Number(val))}</span>
                        </div>
                      )}
                    />
                  }
                />
                <Pie
                  data={donutData}
                  dataKey="value"
                  nameKey="label"
                  innerRadius={56}
                  outerRadius={84}
                  paddingAngle={2}
                  strokeWidth={2}
                  stroke="var(--card)"
                  isAnimationActive={false}
                >
                  {donutData.map((entry) => (
                    <Cell
                      key={entry.category}
                      fill={entry.fill}
                      opacity={activeCategory && activeCategory !== entry.category ? 0.35 : 1}
                      className="cursor-pointer transition-opacity"
                      onClick={() => onSelectCategory(activeCategory === entry.category ? "" : entry.category)}
                    />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>

            <ul className="space-y-2 text-sm">
              {donutData.map((entry) => {
                const pressed = activeCategory === entry.category;
                return (
                  <li key={entry.category}>
                    <button
                      type="button"
                      onClick={() => onSelectCategory(pressed ? "" : entry.category)}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors",
                        pressed ? "bg-surface font-medium" : "hover:bg-surface/60",
                      )}
                    >
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: entry.fill }} aria-hidden="true" />
                      <span className="flex-1 truncate text-foreground">{entry.label}</span>
                      <span className="num text-xs text-muted-foreground">{entry.percent.toFixed(1)}%</span>
                      <span className="num font-medium text-foreground">{formatINR(entry.value)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Card>

      <Card className="min-w-0">
        <CardHeader className="mb-4">
          <div>
            <CardTitle>Monthly trend</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">Last 6 months · click a bar to inspect that month</p>
          </div>
        </CardHeader>

        <ChartContainer config={chartConfig} className="h-[235px] w-full aspect-auto">
          <BarChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="shortLabel" tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} width={54} tickFormatter={(v) => formatCompactInr(Number(v))} />
            <ChartTooltip
              cursor={{ fill: "var(--surface)", opacity: 0.7 }}
              content={
                <ChartTooltipContent
                  labelFormatter={(_val, items) => items?.[0]?.payload?.fullLabel ?? ""}
                  formatter={(val) => (
                    <div className="flex min-w-[120px] items-center justify-between gap-3">
                      <span className="text-muted-foreground">Spent</span>
                      <span className="num font-semibold text-foreground">{formatINR(Number(val))}</span>
                    </div>
                  )}
                />
              }
            />
            <Bar dataKey="total" radius={[8, 8, 0, 0]} maxBarSize={42} isAnimationActive={false}>
              {trendData.map((item) => (
                <Cell
                  key={item.month}
                  fill={item.month === selectedMonth ? "var(--foreground)" : "var(--chart-2)"}
                  className="cursor-pointer transition-opacity hover:opacity-85"
                  onClick={() => onSelectMonth(item.month)}
                />
              ))}
            </Bar>
          </BarChart>
        </ChartContainer>
      </Card>
    </div>
  );
}
