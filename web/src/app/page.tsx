import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-xl border border-border bg-card shadow-sm">
        <div className="h-2 w-full bg-primary" />
        <CardHeader className="space-y-2 pt-6">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary-deep">
              HTU College of Nursing &amp; Health Sciences
            </span>
            <Badge className="bg-status-confirmed-bg text-status-confirmed-fg hover:bg-status-confirmed-bg">
              Step 0 Ready
            </Badge>
          </div>
          <CardTitle className="font-serif text-2xl font-bold text-foreground">
            SupplyTrack Digital Logbook
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            Foundation scaffold initialized for the Central Supply Room
            equipment borrowing, clinical procedure bundling, and stock data
            analysis platform.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 pb-6 text-sm text-muted-foreground">
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/60 p-3 tabular-nums">
            <div>
              <p className="text-xs font-medium text-foreground">Schema</p>
              <p>13 Tables (3NF MySQL)</p>
            </div>
            <div>
              <p className="text-xs font-medium text-foreground">UI System</p>
              <p>HTU Clinical Blue (#006CA7)</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
