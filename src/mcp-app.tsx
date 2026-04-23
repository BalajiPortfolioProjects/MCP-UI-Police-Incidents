import type { App, McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { useApp } from "@modelcontextprotocol/ext-apps/react";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { StrictMode, useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./global.css";

// ─── Types ───────────────────────────────────────────────────────────────────

interface Incident {
  id: string;
  threadId?: string;
  category?: string;
  district?: string;
  municipality?: string;
  area?: string;
  isActive?: boolean;
  text?: string;
  createdOn?: string;
  updatedOn?: string;
  imageUrl?: string | null;
  isEdited?: boolean;
}

interface ApiResponse {
  data?: Incident[];
  entries?: Incident[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function parseIncidents(result: CallToolResult): Incident[] | null {
  if (result.isError) return null;
  const text = result.content?.find((c) => c.type === "text")?.text;
  if (!text) return null;
  try {
    const parsed: ApiResponse = JSON.parse(text);
    return parsed.data ?? parsed.entries ?? (Array.isArray(parsed) ? parsed : null);
  } catch {
    return null;
  }
}

function formatTime(iso?: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("no-NO", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function categoryColor(cat?: string): string {
  const c = (cat ?? "").toLowerCase();
  if (c.includes("trafikk")) return "#f59e0b";
  if (c.includes("ran") || c.includes("vold") || c.includes("drap")) return "#ef4444";
  if (c.includes("brann") || c.includes("ulykke")) return "#f97316";
  if (c.includes("narkotika") || c.includes("rus")) return "#8b5cf6";
  if (c.includes("tyveri") || c.includes("innbrudd")) return "#3b82f6";
  if (c.includes("redning") || c.includes("savnet")) return "#10b981";
  return "#6b7280";
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({ label, value, color }: { label: string; value: number | string; color?: string }) {
  return (
    <div style={{
      background: "var(--color-background-secondary)",
      border: "1px solid var(--color-border)",
      borderRadius: "var(--border-radius-md)",
      padding: "var(--spacing-md)",
      display: "flex",
      flexDirection: "column",
      gap: "var(--spacing-xs)",
      minWidth: 100,
    }}>
      <span style={{ fontSize: "1.6rem", fontWeight: "var(--font-weight-bold)", color: color ?? "var(--color-accent)" }}>
        {value}
      </span>
      <span style={{ fontSize: "var(--font-text-sm-size)", color: "var(--color-text-secondary)" }}>{label}</span>
    </div>
  );
}

// ─── Incident Card ────────────────────────────────────────────────────────────

function IncidentCard({ incident }: { incident: Incident }) {
  const color = categoryColor(incident.category);
  const location = [incident.municipality, incident.area].filter(Boolean).join(", ") || incident.district || "—";

  return (
    <div style={{
      background: "var(--color-background-secondary)",
      border: "1px solid var(--color-border)",
      borderLeft: `4px solid ${color}`,
      borderRadius: "var(--border-radius-md)",
      padding: "var(--spacing-md)",
      display: "flex",
      flexDirection: "column",
      gap: "var(--spacing-xs)",
    }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "var(--spacing-sm)" }}>
        <span style={{ fontWeight: "var(--font-weight-medium)", flex: 1, fontSize: "var(--font-text-md-size)" }}>
          {incident.text ?? "Ingen beskrivelse"}
        </span>
        {incident.category && (
          <span style={{
            fontSize: "var(--font-text-sm-size)",
            background: color + "22",
            color,
            borderRadius: "var(--border-radius-sm)",
            padding: "2px 8px",
            whiteSpace: "nowrap",
            fontWeight: "var(--font-weight-medium)",
            flexShrink: 0,
          }}>
            {incident.category}
          </span>
        )}
      </div>

      <div style={{ display: "flex", gap: "var(--spacing-md)", flexWrap: "wrap", marginTop: "var(--spacing-xs)" }}>
        {location && (
          <span style={{ fontSize: "var(--font-text-sm-size)", color: "var(--color-text-secondary)" }}>
            📍 {location}
          </span>
        )}
        {incident.district && (
          <span style={{ fontSize: "var(--font-text-sm-size)", color: "var(--color-text-secondary)" }}>
            🏛 {incident.district}
          </span>
        )}
        {incident.createdOn && (
          <span style={{ fontSize: "var(--font-text-sm-size)", color: "var(--color-text-secondary)" }}>
            🕐 {formatTime(incident.createdOn)}
          </span>
        )}
        {incident.isActive && (
          <span style={{ fontSize: "var(--font-text-sm-size)", color: "var(--color-success)", fontWeight: "var(--font-weight-medium)" }}>
            ● Active
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Dashboard ────────────────────────────────────────────────────────────────

interface DashboardProps {
  app: App;
  hostContext?: McpUiHostContext;
  searchEnabled: boolean;
  setSearchEnabled: (v: boolean) => void;
  searchQuery: string;
  setSearchQuery: (v: string) => void;
}

function Dashboard({ app, hostContext, searchEnabled, setSearchEnabled, searchQuery, setSearchQuery }: DashboardProps) {
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await app.callServerTool({ name: "fetch-incidents", arguments: {} });
      if (result.isError) {
        const msg = result.content?.find((c) => c.type === "text")?.text ?? "Unknown error";
        setError(msg);
      } else {
        const data = parseIncidents(result);
        if (data) {
          setIncidents(data);
          setLastUpdated(new Date());
        } else {
          setError("Could not parse incident data from API response.");
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [app]);

  // Initial fetch
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Send height to parent iframe for proper sizing
  useEffect(() => {
    const sendHeight = () => {
      const height = document.documentElement.scrollHeight;
      window.parent.postMessage({ type: 'resize', height }, '*');
    };

    sendHeight(); // on mount

    const observer = new ResizeObserver(sendHeight);
    observer.observe(document.body);

    return () => observer.disconnect();
  }, []);

  // Update height when data changes
  useEffect(() => {
    const sendHeight = () => {
      const height = document.documentElement.scrollHeight;
      window.parent.postMessage({ type: 'resize', height }, '*');
    };
    // Small delay to allow DOM to update
    const timeoutId = setTimeout(sendHeight, 100);
    return () => clearTimeout(timeoutId);
  }, [incidents, selectedCategory, searchEnabled]);

  const categories = useMemo(() => {
    if (!incidents) return [];
    const cats = [...new Set(incidents.map((i) => i.category).filter(Boolean))] as string[];
    return cats.sort();
  }, [incidents]);

  const filtered = useMemo(() => {
    if (!incidents) return [];
    let result = incidents;
    
    // Filter by category
    if (selectedCategory !== "all") {
      result = result.filter((i) => i.category === selectedCategory);
    }
    
    // Filter by search query
    if (searchEnabled && searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter((i) => {
        return (
          i.text?.toLowerCase().includes(query) ||
          i.category?.toLowerCase().includes(query) ||
          i.municipality?.toLowerCase().includes(query) ||
          i.area?.toLowerCase().includes(query) ||
          i.district?.toLowerCase().includes(query)
        );
      });
    }
    
    return result;
  }, [incidents, selectedCategory, searchEnabled, searchQuery]);

  const categoryCounts = useMemo(() => {
    if (!incidents) return {} as Record<string, number>;
    return incidents.reduce<Record<string, number>>((acc, i) => {
      const k = i.category ?? "Ukjent";
      acc[k] = (acc[k] ?? 0) + 1;
      return acc;
    }, {});
  }, [incidents]);

  const topCategory = useMemo(() => {
    const entries = Object.entries(categoryCounts);
    if (!entries.length) return "—";
    return entries.sort((a, b) => b[1] - a[1])[0][0];
  }, [categoryCounts]);

  const activeCount = useMemo(() => incidents?.filter((i) => i.isActive).length ?? 0, [incidents]);

  const insets = hostContext?.safeAreaInsets;

  return (
    <div style={{
      display: "flex",
      flexDirection: "column",
      minHeight: "100vh",
      paddingTop: insets?.top,
      paddingRight: insets?.right,
      paddingBottom: insets?.bottom,
      paddingLeft: insets?.left,
    }}>
      {/* Header */}
      <div style={{
        background: "var(--color-background-secondary)",
        borderBottom: "1px solid var(--color-border)",
        padding: "var(--spacing-md) var(--spacing-lg)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "var(--spacing-md)",
        flexShrink: 0,
      }}>
        <div>
          <h1 style={{ fontSize: "var(--font-heading-xl-size)", fontWeight: "var(--font-weight-bold)", display: "flex", alignItems: "center", gap: "var(--spacing-sm)" }}>
            🚔 Politiloggen
          </h1>
          <p style={{ fontSize: "var(--font-text-sm-size)", color: "var(--color-text-secondary)", marginTop: 2 }}>
            Norwegian Police Incident Log
            {lastUpdated && ` · Updated ${formatTime(lastUpdated.toISOString())}`}
          </p>
        </div>

        <button
          onClick={fetchData}
          disabled={loading}
          style={{
            background: loading ? "var(--color-background-tertiary)" : "var(--color-accent)",
            color: loading ? "var(--color-text-secondary)" : "var(--color-text-on-accent)",
            border: "none",
            borderRadius: "var(--border-radius-md)",
            padding: "var(--spacing-sm) var(--spacing-md)",
            fontWeight: "var(--font-weight-medium)",
            display: "flex",
            alignItems: "center",
            gap: "var(--spacing-xs)",
            fontSize: "var(--font-text-sm-size)",
            transition: "opacity 0.15s",
            opacity: loading ? 0.7 : 1,
            whiteSpace: "nowrap",
          }}
        >
          {loading ? "⟳ Refreshing…" : "⟳ Refresh"}
        </button>
      </div>

      {/* Search bar */}
      {searchEnabled && (
        <div style={{
          padding: "var(--spacing-md) var(--spacing-lg)",
          background: "var(--color-background-info)",
          borderBottom: "1px solid var(--color-border)",
          display: "flex",
          alignItems: "center",
          gap: "var(--spacing-sm)",
          flexShrink: 0,
        }}>
          <span style={{ fontSize: "var(--font-text-md-size)", flexShrink: 0 }}>🔍</span>
          <input
            type="text"
            placeholder="Search incidents by text, category, location..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              flex: 1,
              padding: "var(--spacing-sm) var(--spacing-md)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--border-radius-md)",
              fontSize: "var(--font-text-md-size)",
              background: "var(--color-background-primary)",
              color: "var(--color-text-primary)",
              outline: "none",
            }}
            onFocus={(e) => {
              e.currentTarget.style.borderColor = "var(--color-accent)";
            }}
            onBlur={(e) => {
              e.currentTarget.style.borderColor = "var(--color-border)";
            }}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--color-text-secondary)",
                fontSize: "var(--font-text-md-size)",
                cursor: "pointer",
                padding: "var(--spacing-xs)",
              }}
            >
              ✕
            </button>
          )}
          <button
            onClick={() => setSearchEnabled(false)}
            style={{
              background: "var(--color-background-tertiary)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--border-radius-md)",
              padding: "var(--spacing-xs) var(--spacing-sm)",
              fontSize: "var(--font-text-sm-size)",
              color: "var(--color-text-secondary)",
              cursor: "pointer",
            }}
          >
            Hide Search
          </button>
        </div>
      )}

      {/* Stats bar */}
      {incidents && (
        <div style={{
          padding: "var(--spacing-md) var(--spacing-lg)",
          display: "flex",
          gap: "var(--spacing-sm)",
          flexWrap: "wrap",
          borderBottom: "1px solid var(--color-border)",
          flexShrink: 0,
        }}>
          <StatCard label="Total incidents" value={incidents.length} />
          <StatCard label="Categories" value={categories.length} color="#8b5cf6" />
          <StatCard label="Top category" value={topCategory} color={categoryColor(topCategory)} />
          {activeCount > 0 && <StatCard label="Active now" value={activeCount} color="#10b981" />}
        </div>
      )}

      {/* Category filter */}
      {categories.length > 0 && (
        <div style={{
          padding: "var(--spacing-sm) var(--spacing-lg)",
          display: "flex",
          gap: "var(--spacing-xs)",
          flexWrap: "wrap",
          borderBottom: "1px solid var(--color-border)",
          flexShrink: 0,
          alignItems: "center",
        }}>
          <span style={{ fontSize: "var(--font-text-sm-size)", color: "var(--color-text-secondary)", marginRight: "var(--spacing-xs)" }}>
            Filter:
          </span>
          {["all", ...categories].map((cat) => {
            const active = selectedCategory === cat;
            const color = cat === "all" ? "var(--color-accent)" : categoryColor(cat);
            const count = cat === "all" ? incidents!.length : (categoryCounts[cat] ?? 0);
            return (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                style={{
                  background: active ? color : "var(--color-background-tertiary)",
                  color: active ? "var(--color-text-on-accent)" : "var(--color-text-primary)",
                  border: `1px solid ${active ? color : "var(--color-border)"}`,
                  borderRadius: "999px",
                  padding: "2px 10px",
                  fontSize: "var(--font-text-sm-size)",
                  fontWeight: active ? "var(--font-weight-medium)" : "var(--font-weight-normal)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                {cat === "all" ? "All" : cat}
                <span style={{
                  fontSize: "0.7rem",
                  background: active ? "rgba(255,255,255,0.25)" : "var(--color-border)",
                  borderRadius: "999px",
                  padding: "0 5px",
                }}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main content */}
      <div style={{ 
        padding: "var(--spacing-md) var(--spacing-lg)",
      }}>
        {error && (
          <div style={{
            background: "#fef2f2",
            border: "1px solid #fca5a5",
            color: "#dc2626",
            borderRadius: "var(--border-radius-md)",
            padding: "var(--spacing-md)",
            marginBottom: "var(--spacing-md)",
          }}>
            <strong>Error:</strong> {error}
          </div>
        )}

        {loading && !incidents && (
          <div style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            height: 200,
            color: "var(--color-text-secondary)",
            fontSize: "var(--font-heading-md-size)",
            gap: "var(--spacing-sm)",
          }}>
            <span style={{ animation: "spin 1s linear infinite", display: "inline-block" }}>⟳</span>
            Loading incidents…
          </div>
        )}

        {!loading && incidents && filtered.length === 0 && (
          <div style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: "var(--spacing-xl)" }}>
            {searchQuery ? (
              <>
                No incidents found matching "<strong>{searchQuery}</strong>".
                <button
                  onClick={() => setSearchQuery("")}
                  style={{
                    display: "block",
                    margin: "var(--spacing-md) auto 0",
                    background: "var(--color-accent)",
                    color: "var(--color-text-on-accent)",
                    border: "none",
                    borderRadius: "var(--border-radius-md)",
                    padding: "var(--spacing-sm) var(--spacing-md)",
                    cursor: "pointer",
                  }}
                >
                  Clear Search
                </button>
              </>
            ) : (
              "No incidents found for this filter."
            )}
          </div>
        )}

        {!loading && incidents && filtered.length > 0 && (
          <div style={{ 
            marginBottom: "var(--spacing-sm)", 
            color: "var(--color-text-secondary)", 
            fontSize: "var(--font-text-sm-size)" 
          }}>
            Showing {filtered.length} of {incidents.length} incident{incidents.length !== 1 ? 's' : ''}
            {searchQuery && ` matching "${searchQuery}"`}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: "var(--spacing-sm)" }}>
          {filtered.map((incident) => (
            <IncidentCard key={incident.id} incident={incident} />
          ))}
        </div>
      </div>

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}

// ─── Root ─────────────────────────────────────────────────────────────────────

function PoliceApp() {
  const [hostContext, setHostContext] = useState<McpUiHostContext | undefined>();
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const { app, error } = useApp({
    appInfo: { name: "Norwegian Police Incidents", version: "1.0.0" },
    capabilities: {},
    onAppCreated: (app) => {
      app.onteardown = async () => ({});
      app.onerror = console.error;
      app.onhostcontextchanged = (params) => {
        setHostContext((prev) => ({ ...prev, ...params }));
      };
      // Listen for tool results sent by the host (e.g. after Claude calls enable-search)
      app.addEventListener("toolresult", (params) => {
        const state = (params as any)?._meta?.ui?.state;
        if (state?.searchEnabled !== undefined) {
          setSearchEnabled(state.searchEnabled);
        }
        if (state?.searchQuery !== undefined) {
          setSearchQuery(state.searchQuery);
        }
      });
    },
  });

  useEffect(() => {
    if (app) setHostContext(app.getHostContext());
  }, [app]);

  if (error) {
    return (
      <div style={{ padding: 24, color: "var(--color-danger)" }}>
        <strong>Connection error:</strong> {error.message}
      </div>
    );
  }
  if (!app) {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100dvh", color: "var(--color-text-secondary)" }}>
        Connecting…
      </div>
    );
  }

  return <Dashboard app={app} hostContext={hostContext} searchEnabled={searchEnabled} setSearchEnabled={setSearchEnabled} searchQuery={searchQuery} setSearchQuery={setSearchQuery} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PoliceApp />
  </StrictMode>,
);
