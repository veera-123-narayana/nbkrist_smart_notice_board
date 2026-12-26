import { sanitizeNotice } from '../src/store';
import { Notice } from '../src/types';
import QRCode from 'qrcode';

async function runVerification() {
  console.log('================================================================');
  console.log('STEP 3: AUTOMATED VERIFICATION WITH TWO SEPARATE PDFS (A and B)');
  console.log('================================================================\n');

  // 1. Create two separate minimal valid PDF byte buffers
  const pdfABytes = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length 55 >>\nstream\nBT /F1 12 Tf 72 712 Td (NBKRIST NOTICE A: Semester Exams Schedule) Tj ET\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000214 00000 n \ntrailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n320\n%%EOF'
  );

  const pdfBBytes = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length 59 >>\nstream\nBT /F1 12 Tf 72 712 Td (NBKRIST NOTICE B: Campus Placement Drive 2026) Tj ET\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000214 00000 n \ntrailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n324\n%%EOF'
  );

  console.log(`[TEST] Prepared PDF A: ${pdfABytes.length} bytes ("circular_exam_timetable.pdf")`);
  console.log(`[TEST] Prepared PDF B: ${pdfBBytes.length} bytes ("circular_placement_drive.pdf")`);

  // 2. Upload PDF A to /api/storage/upload
  const formDataA = new FormData();
  formDataA.append('file', new Blob([pdfABytes], { type: 'application/pdf' }), 'circular_exam_timetable.pdf');

  const resA = await fetch('http://localhost:3000/api/storage/upload', {
    method: 'POST',
    body: formDataA,
  });
  if (!resA.ok) {
    throw new Error(`Upload A failed with HTTP ${resA.status}`);
  }
  const uploadA = await resA.json();
  console.log('\n[UPLOAD A RESULT]:', JSON.stringify(uploadA, null, 2));

  // 3. Upload PDF B to /api/storage/upload
  const formDataB = new FormData();
  formDataB.append('file', new Blob([pdfBBytes], { type: 'application/pdf' }), 'circular_placement_drive.pdf');

  const resB = await fetch('http://localhost:3000/api/storage/upload', {
    method: 'POST',
    body: formDataB,
  });
  if (!resB.ok) {
    throw new Error(`Upload B failed with HTTP ${resB.status}`);
  }
  const uploadB = await resB.json();
  console.log('\n[UPLOAD B RESULT]:', JSON.stringify(uploadB, null, 2));

  // 4. Construct Notice A and Notice B according to required flow
  const rawNoticeA: Notice = {
    id: `notice-test-a-${Date.now()}`,
    title: 'B.Tech IV Year Semester Exam Time Table',
    department: ['ALL'],
    type: 'pdf',
    url: uploadA.publicUrl,
    pdfUrl: uploadA.publicUrl,
    pdfPath: uploadA.path,
    pdfFileName: uploadA.fileName || 'circular_exam_timetable.pdf',
    qrCodeData: uploadA.publicUrl,
    category: 'exam',
    priority: 'high',
    uploadedBy: 'Controller of Exams',
    createdAt: new Date().toISOString(),
    startDateTime: new Date().toISOString(),
    endDateTime: new Date(Date.now() + 864000000).toISOString(),
    isArchived: false,
  };

  const rawNoticeB: Notice = {
    id: `notice-test-b-${Date.now()}`,
    title: 'Joint Campus Recruitment Placement Drive',
    department: ['CSE', 'ECE'],
    type: 'pdf',
    url: uploadB.publicUrl,
    pdfUrl: uploadB.publicUrl,
    pdfPath: uploadB.path,
    pdfFileName: uploadB.fileName || 'circular_placement_drive.pdf',
    qrCodeData: uploadB.publicUrl,
    category: 'placement',
    priority: 'urgent',
    uploadedBy: 'Placement Officer',
    createdAt: new Date().toISOString(),
    startDateTime: new Date().toISOString(),
    endDateTime: new Date(Date.now() + 864000000).toISOString(),
    isArchived: false,
  };

  // 5. Pass through sanitizeNotice()
  const sanitizedA = sanitizeNotice(rawNoticeA);
  const sanitizedB = sanitizeNotice(rawNoticeB);

  console.log('\n[STORED NOTICE A METADATA]:');
  console.log(`  id:          ${sanitizedA.id}`);
  console.log(`  pdfUrl:      ${sanitizedA.pdfUrl}`);
  console.log(`  pdfPath:     ${sanitizedA.pdfPath}`);
  console.log(`  pdfFileName: ${sanitizedA.pdfFileName}`);
  console.log(`  qrCodeData:  ${sanitizedA.qrCodeData}`);

  console.log('\n[STORED NOTICE B METADATA]:');
  console.log(`  id:          ${sanitizedB.id}`);
  console.log(`  pdfUrl:      ${sanitizedB.pdfUrl}`);
  console.log(`  pdfPath:     ${sanitizedB.pdfPath}`);
  console.log(`  pdfFileName: ${sanitizedB.pdfFileName}`);
  console.log(`  qrCodeData:  ${sanitizedB.qrCodeData}`);

  // 6. QR Component input values
  const qrInputA = sanitizedA.pdfUrl;
  const qrInputB = sanitizedB.pdfUrl;

  // 7. Verify QR encoding generates distinct valid codes
  const qrDataUrlA = await QRCode.toDataURL(qrInputA);
  const qrDataUrlB = await QRCode.toDataURL(qrInputB);

  console.log('\n----------------------------------------------------------------');
  console.log('VERIFICATION ASSERTIONS:');
  console.log('----------------------------------------------------------------');

  const check1 = uploadA.path !== uploadB.path;
  console.log(`1. Unique Storage Paths: A (${uploadA.path}) != B (${uploadB.path}) -> ${check1 ? 'PASS ✅' : 'FAIL ❌'}`);

  const check2 = sanitizedA.pdfUrl === uploadA.publicUrl;
  console.log(`2. Notice A pdfUrl matches upload A -> ${check2 ? 'PASS ✅' : 'FAIL ❌'}`);

  const check3 = sanitizedA.qrCodeData === sanitizedA.pdfUrl;
  console.log(`3. Notice A qrCodeData equals noticeA.pdfUrl -> ${check3 ? 'PASS ✅' : 'FAIL ❌'}`);

  const check4 = sanitizedB.pdfUrl === uploadB.publicUrl;
  console.log(`4. Notice B pdfUrl matches upload B -> ${check4 ? 'PASS ✅' : 'FAIL ❌'}`);

  const check5 = sanitizedB.qrCodeData === sanitizedB.pdfUrl;
  console.log(`5. Notice B qrCodeData equals noticeB.pdfUrl -> ${check5 ? 'PASS ✅' : 'FAIL ❌'}`);

  const check6 = qrInputA !== qrInputB;
  console.log(`6. QR A value != QR B value -> ${check6 ? 'PASS ✅' : 'FAIL ❌'}`);

  const check7 = qrDataUrlA !== qrDataUrlB;
  console.log(`7. Rendered QR Barcode A != Rendered QR Barcode B -> ${check7 ? 'PASS ✅' : 'FAIL ❌'}`);

  const check8 = !qrInputA.includes('nbkristnoticeboard.netlify.app') && !qrInputA.includes('localhost') && !qrInputA.includes('ais-dev');
  console.log(`8. No fallback to Netlify, localhost, or AI Studio preview URL -> ${check8 ? 'PASS ✅' : 'FAIL ❌'}`);

  const allPassed = check1 && check2 && check3 && check4 && check5 && check6 && check7 && check8;
  console.log('----------------------------------------------------------------');
  console.log(`FINAL RESULT: ${allPassed ? 'ALL VERIFICATION CHECKS PASSED ✅' : 'VERIFICATION FAILED ❌'}`);
  console.log('----------------------------------------------------------------');

  if (!allPassed) {
    process.exit(1);
  }
}

runVerification().catch((err) => {
  console.error('[ERROR] Verification script exception:', err);
  process.exit(1);
});
