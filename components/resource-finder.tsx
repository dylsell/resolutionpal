'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { postApi } from '@/lib/client';
import {
  MAX_RESOURCE_AREA_LENGTH, MAX_RESOURCE_QUERY_LENGTH, normalizeResourceArea, normalizeResourceQuery,
  resourceSearchUrl, type ResourceBrief, type ResourceResult,
} from '@/lib/resources';

type Props = {
  brief: ResourceBrief;
  selected?: ResourceResult;
  onChoose: (resource: ResourceResult) => void;
};

export default function ResourceFinder({ brief, selected, onChoose }: Props) {
  const [query, setQuery] = useState(brief.query);
  const [area, setArea] = useState('');
  const [results, setResults] = useState<ResourceResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const request = useRef<AbortController | null>(null);
  const nearby = brief.scope === 'nearby';
  const publicQuery = normalizeResourceQuery(query);
  const publicArea = nearby ? normalizeResourceArea(area) : null;

  useEffect(() => () => request.current?.abort(), []);

  function resetResults() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setResults([]);
    setStatus('');
  }

  async function findResources(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    if (!publicQuery) {
      setStatus('Enter a short search using public information.');
      return;
    }
    if (nearby && !publicArea) {
      setStatus('Enter a city or neighborhood, such as Portland, Maine.');
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setResults([]);
    setStatus('Looking for options…');
    try {
      const { resources } = await postApi<{ resources: ResourceResult[] }>(
        '/api/resources', { query: publicQuery, ...(publicArea ? { area: publicArea } : {}), requestId: crypto.randomUUID() },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const matches = resources.slice(0, 2);
      setResults(matches);
      setStatus(matches.length ? 'Check current details on the source page.' : 'Pal couldn’t verify a match. You can use the search link instead.');
    } catch {
      if (!controller.signal.aborted) {
        setStatus('The lookup is unavailable right now. You can use the search link instead.');
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <section className="resource-finder no-print" aria-labelledby="resource-finder-title">
      <h4 id="resource-finder-title">{brief.title}</h4>
      <p className="resource-finder-purpose">{brief.purpose}</p>
      <form className="resource-finder-form" onSubmit={findResources}>
        {nearby && (
          <>
            <label htmlFor="resource-area">City or neighborhood</label>
            <input id="resource-area" type="search" placeholder="e.g. Portland, Maine" value={area}
              maxLength={MAX_RESOURCE_AREA_LENGTH} autoComplete="off" aria-describedby="resource-privacy-note"
              onChange={event => {
                setArea(event.currentTarget.value);
                resetResults();
              }} />
          </>
        )}
        <div className="resource-finder-actions">
          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? 'Looking…' : nearby ? 'Find options nearby' : 'Find a match'}
          </button>
          {publicQuery && (
            <a className="text-button" href={resourceSearchUrl(brief.scope, publicQuery, publicArea)} target="_blank" rel="noreferrer">
              {nearby ? 'Search Google Maps' : 'Search the web'} <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>
        <p id="resource-privacy-note">
          {nearby ? 'This shares the search and your general area with OpenAI.' : 'This shares the search terms with OpenAI.'}
        </p>
        <details className="resource-search-edit">
          <summary>Edit search terms</summary>
          <label htmlFor="resource-query">Search terms</label>
          <input id="resource-query" type="search" value={query} maxLength={MAX_RESOURCE_QUERY_LENGTH}
            autoComplete="off" aria-describedby="resource-privacy-note" onChange={event => {
              setQuery(event.currentTarget.value);
              resetResults();
            }} />
        </details>
      </form>
      <p className="resource-finder-status" role="status">{status}</p>
      {results.length > 0 && (
        <ul className="resource-finder-results" aria-label="Resource suggestions">
          {results.map(resource => {
            const saved = selected?.title === resource.title && selected.sourceUrl === resource.sourceUrl;
            return (
              <li key={resource.title + resource.sourceUrl}>
                <h5>{resource.title}</h5>
                {resource.sourceNote && <p>{resource.sourceNote}</p>}
                <div className="resource-finder-actions">
                  <a className="text-button" href={resource.sourceUrl} target="_blank" rel="noreferrer"
                    aria-label={'View source for ' + resource.title}>
                    View source <span aria-hidden="true">↗</span>
                  </a>
                  <button className="button button-outline" type="button" disabled={saved} onClick={() => {
                    onChoose(resource);
                    setStatus(resource.title + ' is saved with your plan.');
                  }}>
                    {saved ? 'Option saved' : 'Use this option'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
