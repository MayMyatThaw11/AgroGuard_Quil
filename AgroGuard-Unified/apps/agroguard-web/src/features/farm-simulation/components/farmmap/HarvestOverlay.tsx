import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Popup, type MapLayerMouseEvent } from 'maplibre-gl';
import type { FarmMapEngine } from '../../lib/farmmap/engine/engineTypes.ts';
import regions from '../../lib/farmmap/mm-admin1.json';
import { largestLoss, millionMMK } from '../../lib/farmmap/floodExposure.ts';

const source = 'aq-mm-divisions';
const fill = source + '-fill';
const line = source + '-line';

export function HarvestOverlay({ engine, flagged = [], historical = false, content }: {
  engine: FarmMapEngine;
  flagged?: string[];
  historical?: boolean;
  content: (name: string) => React.ReactNode;
}) {
  const [target, setTarget] = useState<{name:string; node:HTMLElement}>();
  const marked = JSON.stringify(flagged);
  useEffect(() => {
    const map = engine.map();
    const node = document.createElement('div');
    node.className = 'aq-watch-tip';
    const popup = new Popup({
      closeButton:false, closeOnClick:false, focusAfterOpen:false, offset:16,
      className:'aq-watch-popup', maxWidth:'235px',
    }).setDOMContent(node);
    const alerts = new Set<string>(JSON.parse(marked));
    let selected: number | undefined;
    const clear = () => {
      if (selected === undefined) return;
      if (map.getSource(source)) map.setFeatureState({source,id:selected},{active:false});
      selected = undefined;
      popup.remove();
      setTarget(undefined);
    };
    const move = (event: MapLayerMouseEvent) => {
      const id = event.features?.[0]?.id;
      if (typeof id !== 'number' || !regions[id]) return clear();
      if (id !== selected) {
        clear();
        selected = id;
        map.setFeatureState({source,id},{active:true});
        setTarget({name:regions[id].name,node});
      }
      popup.setLngLat(event.lngLat);
      if (!popup.isOpen()) popup.addTo(map);
    };
    map.addSource(source, {type:'geojson', data:{
      type:'FeatureCollection',
      features:regions.map(({name,polys},id) => ({
        type:'Feature',id,properties:{flagged:alerts.has(name),loss:millionMMK[name]?.loss ?? -1},
        geometry:{type:'MultiPolygon',coordinates:polys},
      })),
    }});
    map.addLayer({id:fill, type:'fill', source, maxzoom:10, paint:{
      'fill-color':historical ?
        ['interpolate',['linear'],['get','loss'],-1,'#98a7af',0,'#6dafa6',largestLoss,'#fa9b4c'] :
        ['case',['get','flagged'],'#edb66b','#66cbb5'],
      'fill-opacity':historical ?
        ['case',['boolean',['feature-state','active'],false],0.64,['<',['get','loss'],0],0.04,0.38] :
        ['case',['boolean',['feature-state','active'],false],0.26,['get','flagged'],0.14,0.025],
    }});
    map.addLayer({id:line, type:'line', source, maxzoom:10, paint:{
      'line-color':['case',['get','flagged'],'#edb66b','#bdddd4'],
      'line-width':['case',['boolean',['feature-state','active'],false],2,0.85],
      'line-opacity':0.8,
    }});
    map.on('mousemove',fill,move);
    map.on('mouseleave',fill,clear);
    map.on('movestart',clear);
    return () => {
      map.off('mousemove',fill,move);
      map.off('mouseleave',fill,clear);
      map.off('movestart',clear);
      popup.remove();
      setTarget(undefined);
      if (map.getLayer(line)) map.removeLayer(line);
      if (map.getLayer(fill)) map.removeLayer(fill);
      if (map.getSource(source)) map.removeSource(source);
    };
  },[engine,marked,historical]);
  return target ? createPortal(content(target.name),target.node) : null;
}
