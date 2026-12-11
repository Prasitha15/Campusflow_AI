// Agent 5 - Document: generates the PDF draft with PDFKit, only if a human approval exists.
module.exports = {
  name: 'document',
  stage: 'document',
  async run({ request }, tools) {
    const approval = await tools.call('approval.read', { requestId: request.id });
    if (!approval || approval.status !== 'approved' || !approval.decided_by) {
      throw new Error('Document Agent refused: no human approval on record');
    }
    const doc = await tools.call('pdf.generate', { requestId: request.id, approvalId: approval.id });
    return {
      next: 'notification',
      summary: `Generated PDF draft "${doc.title}" (${doc.fileName}) after approval by ${approval.decided_by_name}.`,
      state: { documentId: doc.id, file: doc.fileName, outcome: 'approved' },
    };
  },
};
