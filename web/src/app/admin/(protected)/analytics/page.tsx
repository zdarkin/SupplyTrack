import { getStockAnalyticsReport } from "@/lib/analytics";
import { remoteApiFetch } from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import { DesktopOfflineNotice } from "@/components/admin/desktop-offline-notice";
import { AnalyticsDashboard } from "@/components/admin/analytics-dashboard";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  if (isDesktopMode()) {
    const remote = await remoteApiFetch("/api/admin/analytics?days=60&alpha=0.3", {
      timeoutMs: 6000,
    });
    if (!remote.ok || !remote.response.ok) {
      return <DesktopOfflineNotice sectionName="Analytics" />;
    }
    const data = (await remote.response.json().catch(() => null)) as {
      report?: Awaited<ReturnType<typeof getStockAnalyticsReport>>;
    } | null;
    if (!data?.report) {
      return <DesktopOfflineNotice sectionName="Analytics" />;
    }
    return <AnalyticsDashboard initialReport={data.report} />;
  }

  const initialReport = await getStockAnalyticsReport({
    days: 60,
    alpha: 0.3,
  });

  return <AnalyticsDashboard initialReport={initialReport} />;
}
