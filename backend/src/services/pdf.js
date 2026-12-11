// PDF generation with PDFKit. Called only by the Document Agent after human approval.
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');
const config = require('../config');

const NAVY = '#0b2a5b';
const TITLES = {
  bonafide_certificate: 'BONAFIDE CERTIFICATE',
  transcript_request: 'TRANSCRIPT ISSUANCE LETTER',
  fee_receipt_duplicate: 'DUPLICATE FEE RECEIPT CONFIRMATION',
  leave_application: 'LEAVE APPROVAL LETTER',
  noc_request: 'NO OBJECTION CERTIFICATE',
  hostel_request: 'HOSTEL ALLOTMENT LETTER',
  id_card_reissue: 'ID CARD RE-ISSUE AUTHORISATION',
  scholarship_inquiry: 'SCHOLARSHIP ENQUIRY RESPONSE',
  general_inquiry: 'OFFICIAL RESPONSE LETTER',
};
const f = (r, k) => (r.extracted_fields && r.extracted_fields[k]) || null;

function bodyFor(r, who) {
  const s = `${r.student_name}${r.roll_no ? ` (Roll No. ${r.roll_no})` : ''}`;
  const prog = r.program ? `, enrolled in ${r.program}${r.year_of_study ? `, year ${r.year_of_study}` : ''}` : '';
  switch (r.category) {
    case 'bonafide_certificate':
      return `This is to certify that ${s}${prog}, is a bonafide student of this institution.${f(r, 'purpose') ? ` This certificate is issued for the purpose of: ${f(r, 'purpose')}.` : ''}`;
    case 'transcript_request':
      return `The request of ${s}${prog}, for an official transcript has been approved by ${who}. Purpose: ${f(r, 'purpose') || 'not stated'}. Copies: ${f(r, 'copies') || '1'}. The Examination Cell will process the transcript for issue.`;
    case 'fee_receipt_duplicate':
      return `The request of ${s}${prog}, for a duplicate fee receipt${f(r, 'semester') ? ` for ${f(r, 'semester')}` : ''} has been approved. The Accounts Office will issue the duplicate receipt.`;
    case 'leave_application':
      return `The leave application of ${s}${prog}, from ${f(r, 'from_date') || '—'} to ${f(r, 'to_date') || '—'} has been approved. Reason recorded: ${f(r, 'reason') || '—'}.`;
    case 'noc_request':
      return `This is to state that the institution has no objection to ${s}${prog}, undertaking ${f(r, 'purpose') || 'the stated activity'} with ${f(r, 'organization') || 'the stated organisation'}${f(r, 'duration') ? ` for a duration of ${f(r, 'duration')}` : ''}.`;
    case 'hostel_request':
      return `The hostel request of ${s}${prog}, (${f(r, 'room_type') || 'room type unspecified'}) has been approved. Reason: ${f(r, 'reason') || '—'}. The Hostel Office will confirm allotment details.`;
    case 'id_card_reissue':
      return `The re-issue of the identity card for ${s}${prog}, has been approved. Reason: ${f(r, 'reason') || '—'}.`;
    case 'scholarship_inquiry':
      return `This responds to the scholarship enquiry of ${s}${prog}, regarding ${f(r, 'scholarship_name') || 'the stated scheme'}. The documents submitted have been reviewed by ${who}.`;
    default:
      return `This is in response to the request submitted by ${s}${prog}: "${r.title}". The request has been reviewed and approved by ${who}.`;
  }
}

/** @returns {Promise<{title:string,fileName:string}>} */
function generate({ request, approval, approver, departmentName }) {
  fs.mkdirSync(config.generatedDir, { recursive: true });
  const fileName = `${request.ref_no || 'REQ' + request.id}-${Date.now()}.pdf`.replace(/[^A-Za-z0-9._-]/g, '_');
  const filePath = path.join(config.generatedDir, fileName);
  const title = TITLES[request.category] || TITLES.general_inquiry;
  const who = `${approver.name} (${departmentName})`;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: title, Author: 'CampusFlow AI' } });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    doc.rect(0, 0, doc.page.width, 90).fill(NAVY);
    doc.fillColor('#fff').fontSize(22).font('Helvetica-Bold').text('CampusFlow College', 56, 28);
    doc.fontSize(10).font('Helvetica').text(`${departmentName}  |  Administrative Office`, 56, 56);

    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(16).text(title, 56, 125, { align: 'center' });
    doc.moveTo(180, 150).lineTo(doc.page.width - 180, 150).strokeColor(NAVY).lineWidth(1.5).stroke();

    doc.fillColor('#222').font('Helvetica').fontSize(10.5);
    doc.text(`Reference No: ${request.ref_no || request.id}`, 56, 175);
    doc.text(`Date: ${new Date().toISOString().slice(0, 10)}`, 56, 175, { align: 'right' });

    doc.moveDown(2).fontSize(12).fillColor('#111').text(bodyFor(request, who), { align: 'justify', lineGap: 5 });
    if (approval.remarks) {
      doc.moveDown(1).font('Helvetica-Oblique').fontSize(11).fillColor('#333').text(`Remarks from reviewing officer: ${approval.remarks}`, { lineGap: 3 });
    }

    doc.moveDown(3).font('Helvetica-Bold').fontSize(11).fillColor(NAVY).text('Approval record');
    doc.font('Helvetica').fontSize(10.5).fillColor('#222')
      .text(`Approved by: ${approver.name}`)
      .text(`Department: ${departmentName}`)
      .text(`Decision time: ${approval.decided_at ? new Date(approval.decided_at).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '—'}`);

    doc.moveDown(4).text('______________________________', { align: 'right' }).text('Authorised signatory / Seal', { align: 'right' });
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#666')
      .text('DRAFT generated by CampusFlow AI after human approval. Requires signature and seal of the authorised official to be valid.',
        56, doc.page.height - 70, { align: 'center', width: doc.page.width - 112 });
    doc.end();
    stream.on('finish', () => resolve({ title, fileName }));
    stream.on('error', reject);
  });
}

module.exports = { generate };
