"use client";

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { api } from '@/lib/api/client';

import PageShell from '@/components/PageShell';
import PageTabs from '@/components/PageTabs';
import { PageContainer, SectionCard, FilterToolbar, StatusBadge, LoadingState, EmptyState } from '@/components/ui';

function ReportsContent() {
  const searchParams = useSearchParams();
  const tab = searchParams.get('tab') || 'idle';

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  
  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 20;

  useEffect(() => {
    api.equipment.reports()
      .then(data => {
        setReports(data);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setReports({ error: err.message || 'Network error or backend unavailable' });
        setLoading(false);
      });
  }, []);

  const handleExportCSV = () => {
    if (filteredReports.length === 0) return alert('No data to export');
    const headers = ['Vehicle Number', 'Status', 'Last Department', 'Out Time', 'Duration (Mins)', 'Cleared At'];
    const rows = filteredReports.map(r => [
      r.vehicleNumber,
      r.status,
      r.lastDepartment,
      new Date(r.outTime).toLocaleString(),
      r.durationMinutes,
      r.clearedAt ? new Date(r.clearedAt).toLocaleString() : 'N/A'
    ]);
    
    const csvContent = "data:text/csv;charset=utf-8," 
      + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
      
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `idle_report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const toolbar = (
    <button 
      onClick={handleExportCSV}
      className="btn-primary"
      style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
    >
      <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
      Export CSV
    </button>
  );

  const tabs = [
    { label: 'Idle Report', path: '/equipment/reports?tab=idle' },
    { label: 'Activity Report', path: '/equipment/reports?tab=activity' }
  ];

  if (reports && reports.error) {
    return (
      <PageShell title="Equipment Reports" toolbar={toolbar}>
        <PageTabs tabs={tabs} />
        <div className="card text-center text-red-500">
          <h2 className="text-xl font-bold">Error Loading Reports</h2>
          <p>{reports.error}</p>
        </div>
      </PageShell>
    );
  }

  const safeReports = Array.isArray(reports) ? reports : [];

  const filteredReports = safeReports.filter(r => 
    (r.vehicleNumber || '').toLowerCase().includes(filter.toLowerCase()) ||
    (r.lastDepartment || '').toLowerCase().includes(filter.toLowerCase()) ||
    (r.status || '').toLowerCase().includes(filter.toLowerCase())
  );

  const totalPages = Math.ceil(filteredReports.length / itemsPerPage);
  const currentData = filteredReports.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <PageShell
      title="Equipment Reports"
      description="Search and view historical operational data across the enterprise."
      toolbar={toolbar}
    >
      <PageTabs tabs={tabs} />

      <PageContainer>
        {tab === 'activity' ? (
          <EmptyState
            title="Activity Report Coming Soon"
            description="Activity Report is currently being constructed."
          />
        ) : (
          <>
            <FilterToolbar
              actions={
                <span className="sams-form-field__hint">
                  Showing {currentData.length} of {filteredReports.length} records
                </span>
              }
            >
              <div className="sams-filter-bar__field" style={{ maxWidth: '420px' }}>
                <label htmlFor="equipment-report-search">Search Reports</label>
                <input
                  id="equipment-report-search"
                  type="text"
                  placeholder="Search by vehicle, department, status..."
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>
            </FilterToolbar>

            {loading ? (
              <LoadingState message="Loading equipment reports…" />
            ) : (
              <SectionCard
                flush
                footer={
                  totalPages > 1 ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', margin: '0 auto' }}>
                      <button
                        onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                        disabled={currentPage === 1}
                        className="btn-secondary btn-sm"
                      >
                        Previous
                      </button>
                      <span className="sams-form-field__hint">
                        Page {currentPage} of {totalPages}
                      </span>
                      <button
                        onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                        disabled={currentPage === totalPages}
                        className="btn-secondary btn-sm"
                      >
                        Next
                      </button>
                    </div>
                  ) : null
                }
              >
                <div className="sams-table-wrap" style={{ border: 'none', borderRadius: 0, boxShadow: 'none' }}>
                  <table className="sams-table">
                    <thead>
                      <tr>
                        <th>Vehicle Number</th>
                        <th>Status</th>
                        <th>Last Department</th>
                        <th>Out Time</th>
                        <th>Duration (Mins)</th>
                        <th>Cleared At</th>
                        <th style={{ textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentData.map((r) => (
                        <tr key={r._id} className={r.status === 'Active' ? 'row-inactive' : ''}>
                          <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{r.vehicleNumber}</td>
                          <td>
                            <StatusBadge variant={r.status === 'Active' ? 'danger' : 'success'}>
                              {r.status}
                            </StatusBadge>
                          </td>
                          <td>{r.lastDepartment}</td>
                          <td>{new Date(r.outTime).toLocaleString()}</td>
                          <td style={{ fontWeight: 500 }}>
                            {Math.floor(r.durationMinutes / 60) > 0 ? `${Math.floor(r.durationMinutes / 60)}h ` : ''}
                            {r.durationMinutes % 60}m
                          </td>
                          <td>{r.clearedAt ? new Date(r.clearedAt).toLocaleString() : '—'}</td>
                          <td>
                            <div className="sams-table__actions">
                              <Link href={`/vehicles/${r._id}`} className="btn-secondary btn-sm">
                                Timeline
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {currentData.length === 0 && (
                        <tr>
                          <td colSpan="7" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                            No report records match your search.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </SectionCard>
            )}
          </>
        )}
      </PageContainer>
    </PageShell>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <ReportsContent />
    </Suspense>
  );
}
