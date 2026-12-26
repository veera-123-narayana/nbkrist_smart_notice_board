import { INITIAL_NOTICES } from '../src/data';
import { repairNoticeQrCodes } from '../src/services/migrations/repairNoticeQrCodes';
import { Notice } from '../src/types';

async function runMigration() {
  console.log('================================================================');
  console.log('ONE-TIME MIGRATION: REPAIR NOTICE QR CODES AND PDF URLS');
  console.log('================================================================\n');

  // Also include simulated legacy notices with mismatched or missing QR codes to demonstrate migration
  const legacyTestNotices: Notice[] = [
    ...INITIAL_NOTICES,
    {
      id: 'legacy-notice-mismatched-qr',
      title: 'Legacy Notice: Special Supplementary Exams',
      department: ['ECE'],
      type: 'pdf',
      url: 'https://mfqjklbmtxddunmwww.supabase.co/storage/v1/object/public/notice-files/circulars/legacy_exam_101.pdf',
      pdfUrl: 'https://mfqjklbmtxddunmwww.supabase.co/storage/v1/object/public/notice-files/circulars/legacy_exam_101.pdf',
      pdfPath: 'circulars/legacy_exam_101.pdf',
      pdfFileName: 'legacy_exam_101.pdf',
      qrCodeData: 'https://nbkristnoticeboard.netlify.app/legacy', // Wrong legacy URL
      category: 'exam',
      priority: 'high',
      uploadedBy: 'Examination Cell',
      createdAt: '2026-05-01T09:00:00Z',
      startDateTime: '2026-05-01T09:00:00Z',
      endDateTime: '2026-05-15T17:00:00Z',
      isArchived: false,
    },
    {
      id: 'legacy-notice-missing-pdfurl',
      title: 'Legacy Notice: Library Timings & Book Return Schedule',
      department: ['ALL'],
      type: 'pdf',
      url: 'https://drive.google.com/file/d/1XyZ987LibraryNoticePdf/view',
      driveUrl: 'https://drive.google.com/file/d/1XyZ987LibraryNoticePdf/view',
      pdfUrl: '', // Missing
      qrCodeData: '', // Missing
      category: 'circular',
      priority: 'normal',
      uploadedBy: 'Chief Librarian',
      createdAt: '2026-05-10T10:00:00Z',
      startDateTime: '2026-05-10T09:00:00Z',
      endDateTime: '2026-05-30T17:00:00Z',
      isArchived: false,
    },
    {
      id: 'legacy-notice-stale-localhost',
      title: 'Legacy Notice: Sports Day Registration',
      department: ['ALL'],
      type: 'pdf',
      url: 'http://localhost:3000/uploads/stale_sports.pdf',
      pdfUrl: 'http://localhost:3000/uploads/stale_sports.pdf',
      qrCodeData: 'http://localhost:3000/uploads/stale_sports.pdf', // Stale localhost QR
      category: 'event',
      priority: 'normal',
      uploadedBy: 'Physical Director',
      createdAt: '2026-05-12T11:00:00Z',
      startDateTime: '2026-05-12T09:00:00Z',
      endDateTime: '2026-05-20T17:00:00Z',
      isArchived: false,
    }
  ];

  console.log(`Checking ${legacyTestNotices.length} notices for QR code consistency...\n`);

  const { updatedNotices, result } = repairNoticeQrCodes(legacyTestNotices);

  console.log('----------------------------------------------------------------');
  console.log('MIGRATION SUMMARY:');
  console.log('----------------------------------------------------------------');
  console.log(`Total notices evaluated:  ${result.totalNoticesChecked}`);
  console.log(`Notices repaired/changed: ${result.noticesRepairedCount}\n`);

  if (result.repairedNotices.length > 0) {
    console.log('REPAIRED NOTICES DETAIL:');
    result.repairedNotices.forEach((n, idx) => {
      console.log(`\n[${idx + 1}] ID: ${n.id}`);
      console.log(`    Title:               "${n.title}"`);
      console.log(`    Reason:              ${n.reason}`);
      console.log(`    Previous qrCodeData: ${n.previousQrCodeData || '<EMPTY>'}`);
      console.log(`    Repaired qrCodeData: ${n.newQrCodeData}`);
      console.log(`    Notice pdfUrl:       ${n.pdfUrl}`);
      console.log(`    Verified Match:      ${n.newQrCodeData === n.pdfUrl ? 'CONFIRMED MATCH ✅' : 'MISMATCH ❌'}`);
    });
  } else {
    console.log('All existing notices already have matching qrCodeData and pdfUrl.');
  }

  console.log('\n----------------------------------------------------------------');
  console.log('MIGRATION EXECUTION COMPLETED SUCCESSFULLY ✅');
  console.log('----------------------------------------------------------------');
}

runMigration().catch((err) => {
  console.error('[ERROR] Migration failed:', err);
  process.exit(1);
});
