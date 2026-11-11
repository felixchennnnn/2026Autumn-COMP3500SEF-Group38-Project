import { useEffect, useRef, useState } from 'react';
import { Alert, Typography } from 'antd';
import { useI18n } from '../i18n/LanguageProvider';

export interface TrackingMapPoint {
  lat: number;
  lng: number;
  title: string;
}

interface TrackingMapProps {
  points: TrackingMapPoint[];
  height?: number;
}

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

export function TrackingMap({ points, height = 280 }: TrackingMapProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!apiKey || points.length === 0) return;
    let cancelled = false;

    void loadGoogleMaps(apiKey)
      .then((googleMaps) => {
        if (cancelled || !containerRef.current) return;
        setError(null);
        const map = new googleMaps.maps.Map(containerRef.current, {
          center: { lat: points[0]!.lat, lng: points[0]!.lng },
          zoom: 11,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        const bounds = new googleMaps.maps.LatLngBounds();
        for (const point of points) {
          const position = { lat: point.lat, lng: point.lng };
          bounds.extend(position);
          new googleMaps.maps.Marker({ map, position, title: point.title });
        }
        if (points.length > 1) map.fitBounds(bounds);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : t('tracking.map.error'));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [points, t]);

  if (!apiKey) {
    return <Alert type="info" showIcon message={t('tracking.map.noKey')} />;
  }
  if (points.length === 0) {
    return <Alert type="info" showIcon message={t('tracking.map.noPoints')} />;
  }

  return (
    <div>
      <div
        ref={containerRef}
        style={{ width: '100%', height, borderRadius: 8, background: '#f0f0f0' }}
      />
      {error && (
        <Typography.Text type="danger" style={{ display: 'block', marginTop: 8 }}>
          {t('tracking.map.error')}: {error}
        </Typography.Text>
      )}
    </div>
  );
}
