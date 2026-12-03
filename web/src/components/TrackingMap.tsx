import { useEffect, useRef, useState } from 'react';
import { Alert, Spin, Typography } from 'antd';
import { useI18n } from '../i18n/LanguageProvider';

export interface TrackingMapPoint {
  lat: number;
  lng: number;
  title: string;
  /** Extra lines shown when the numbered marker is clicked. */
  description?: string;
  timeText?: string;
  source?: string;
  /** Marker color; defaults to the brand blue. */
  color?: string;
}

interface TrackingMapProps {
  points: TrackingMapPoint[];
  height?: number;
}

const DEFAULT_COLOR = '#1677ff';

const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
let loaderPromise: Promise<typeof google> | null = null;

function loadGoogleMaps(key: string): Promise<typeof google> {
  if (window.google?.maps) return Promise.resolve(window.google);
  if (!loaderPromise) {
    loaderPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly`;
      script.async = true;
      script.onload = () => {
        if (window.google?.maps) resolve(window.google);
        else reject(new Error('Google Maps did not initialize'));
      };
      script.onerror = () => reject(new Error('Google Maps script failed to load'));
      document.head.appendChild(script);
    });
  }
  return loaderPromise;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Google Maps stacks pins that share a coordinate, making the ones underneath
 * unclickable. Fan duplicate coordinates out in a small circle for display.
 */
function spreadOverlappingPoints(
  points: TrackingMapPoint[],
): { lat: number; lng: number }[] {
  const groups = new Map<string, number[]>();
  points.forEach((point, index) => {
    const key = `${point.lat.toFixed(4)}:${point.lng.toFixed(4)}`;
    const group = groups.get(key) ?? [];
    group.push(index);
    groups.set(key, group);
  });

  const positions = points.map((point) => ({ lat: point.lat, lng: point.lng }));
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const radius = 0.0012;
    group.forEach((pointIndex, order) => {
      const point = points[pointIndex]!;
      const angle = (2 * Math.PI * order) / group.length - Math.PI / 2;
      const lngScale = Math.max(Math.cos((point.lat * Math.PI) / 180), 0.2);
      positions[pointIndex] = {
        lat: point.lat + radius * Math.sin(angle),
        lng: point.lng + (radius * Math.cos(angle)) / lngScale,
      };
    });
  }
  return positions;
}

function numberedMarkerIcon(
  googleMaps: typeof google,
  label: number,
  color: string,
): google.maps.Icon {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="46" viewBox="0 0 36 46">
  <path d="M18 44.5C18 44.5 4 27.4 4 17.5C4 8.4 10.3 2 18 2C25.7 2 32 8.4 32 17.5C32 27.4 18 44.5 18 44.5Z" fill="${color}" stroke="#ffffff" stroke-width="2"/>
  <circle cx="18" cy="17" r="10" fill="#ffffff"/>
  <text x="18" y="21.5" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" fill="${color}">${label}</text>
</svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new googleMaps.maps.Size(36, 46),
    anchor: new googleMaps.maps.Point(18, 45),
  };
}

function infoWindowHtml(
  point: TrackingMapPoint,
  index: number,
  labels: { time: string; source: string },
): string {
  const color = escapeHtml(point.color ?? DEFAULT_COLOR);
  const parts = [
    `<div style="max-width:260px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.5;">`,
    `<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">`,
    `<span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:${color};color:#fff;font-size:12px;font-weight:700;flex:none;">${index + 1}</span>`,
    `<span style="font-weight:600;color:#111;">${escapeHtml(point.title)}</span>`,
    `</div>`,
  ];
  if (point.description) {
    parts.push(`<div style="color:#595959;">${escapeHtml(point.description)}</div>`);
  }
  if (point.timeText || point.source) {
    const meta: string[] = [];
    if (point.timeText) {
      meta.push(`${escapeHtml(labels.time)}: ${escapeHtml(point.timeText)}`);
    }
    if (point.source) {
      meta.push(`${escapeHtml(labels.source)}: ${escapeHtml(point.source)}`);
    }
    parts.push(
      `<div style="margin-top:6px;font-size:12px;color:#8c8c8c;">${meta.join(' · ')}</div>`,
    );
  }
  parts.push('</div>');
  return parts.join('');
}

export function TrackingMap({ points, height = 280 }: TrackingMapProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointsRef = useRef(points);
  pointsRef.current = points;
  // Re-build only when marker data actually changes (parents may pass new arrays).
  const pointsKey = JSON.stringify(points);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const currentPoints = pointsRef.current;
    if (!apiKey || currentPoints.length === 0) return;
    let cancelled = false;
    setReady(false);

    // Google calls this global hook when the key is invalid, restricted, or the
    // Maps JavaScript API is not enabled for its project.
    const authFailure = () => {
      if (cancelled) return;
      setReady(false);
      setError(t('tracking.map.authError'));
    };
    (window as Window & { gm_authFailure?: () => void }).gm_authFailure = authFailure;

    void loadGoogleMaps(apiKey)
      .then((googleMaps) => {
        if (cancelled || !containerRef.current) return;
        setError(null);
        containerRef.current.innerHTML = '';

        const positions = spreadOverlappingPoints(currentPoints);
        const map = new googleMaps.maps.Map(containerRef.current, {
          center: positions[0]!,
          zoom: 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          clickableIcons: false,
          gestureHandling: 'cooperative',
        });

        if (positions.length > 1) {
          // White casing keeps the route readable on any basemap.
          new googleMaps.maps.Polyline({
            map,
            path: positions,
            strokeColor: '#ffffff',
            strokeOpacity: 0.9,
            strokeWeight: 8,
            zIndex: 1,
          });
          new googleMaps.maps.Polyline({
            map,
            path: positions,
            strokeColor: DEFAULT_COLOR,
            strokeOpacity: 0.85,
            strokeWeight: 4,
            zIndex: 2,
            icons: [
              {
                icon: {
                  path: googleMaps.maps.SymbolPath.FORWARD_CLOSED_ARROW,
                  scale: 2.2,
                  strokeColor: '#ffffff',
                  fillColor: DEFAULT_COLOR,
                  fillOpacity: 1,
                },
                offset: '0%',
                repeat: '110px',
              },
            ],
          });
        }

        const infoWindow = new googleMaps.maps.InfoWindow();
        currentPoints.forEach((point, index) => {
          const marker = new googleMaps.maps.Marker({
            map,
            position: positions[index]!,
            title: point.title,
            icon: numberedMarkerIcon(googleMaps, index + 1, point.color ?? DEFAULT_COLOR),
            zIndex: 10 + index,
          });
          marker.addListener('click', () => {
            infoWindow.setContent(
              infoWindowHtml(point, index, {
                time: t('tracking.map.time'),
                source: t('tracking.map.source'),
              }),
            );
            infoWindow.open(map, marker);
          });
        });

        if (positions.length === 1) {
          map.setCenter(positions[0]!);
          map.setZoom(14);
        } else {
          const bounds = new googleMaps.maps.LatLngBounds();
          for (const position of positions) bounds.extend(position);
          map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
        }
        setReady(true);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setReady(false);
          setError(cause instanceof Error ? cause.message : t('tracking.map.error'));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pointsKey, t]);

  if (!apiKey) {
    return <Alert type="info" showIcon message={t('tracking.map.noKey')} />;
  }
  if (points.length === 0) {
    return <Alert type="info" showIcon message={t('tracking.map.noPoints')} />;
  }

  return (
    <div>
      <div style={{ position: 'relative' }}>
        <div
          ref={containerRef}
          style={{
            width: '100%',
            height,
            borderRadius: 8,
            background: '#f0f0f0',
            overflow: 'hidden',
          }}
        />
        {!ready && !error && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              background: 'rgba(255, 255, 255, 0.65)',
              borderRadius: 8,
              pointerEvents: 'none',
            }}
          >
            <Spin />
          </div>
        )}
      </div>
      {error ? (
        <Typography.Text type="danger" style={{ display: 'block', marginTop: 8 }}>
          {t('tracking.map.error')}: {error}
        </Typography.Text>
      ) : (
        <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
          {t('tracking.map.hint')}
        </Typography.Text>
      )}
    </div>
  );
}
