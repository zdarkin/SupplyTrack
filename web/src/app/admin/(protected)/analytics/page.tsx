import { getStockAnalyticsReport } from "@/lib/analytics";
import { AnalyticsDashboard } from "@/components/admin/analytics-dashboard";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const initialReport = await getStockAnalyticsReport({
    days: 60,
    alpha: 0.35,
  });

  return <AnalyticsDashboard initialReport={initialReport} />;
}
