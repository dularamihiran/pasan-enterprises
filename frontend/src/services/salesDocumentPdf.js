import jsPDF from 'jspdf';
import {
  numberToWords,
  formatNumberWithCommas,
  normalizePdfDescriptionText,
  loadImageAsBase64
} from '../utils/pdfHelpers';
import { formatPaymentMethod } from '../constants/payments';

const MARGIN = 15;
const CONTENT_TOP = 55; // first line below the letterhead
const FOOTER_SPACE = 20;

const formatDate = (value) => {
  const d = new Date(value);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

const cleanText = (text) =>
  normalizePdfDescriptionText(text).replace(/≥/g, '>=').replace(/≤/g, '<=');

// Builds the PDF of a saved proforma invoice or sales order, exactly as returned
// by the API. PDFs are never stored: they are generated again on every download.
//  - title:    e.g. "PROFORMA INVOICE"
//  - details:  lines for the top right corner (number, date, ...)
//  - payments: true to include the payment records and balance (sales orders)
const buildSalesDocumentPDF = (record, { title, details, payments = false }, logo) => {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const rightEdge = pageWidth - MARGIN;
  const contentWidth = pageWidth - MARGIN * 2;
  const bottomLimit = pageHeight - FOOTER_SPACE;
  let y = CONTENT_TOP;

  const setFont = (style, size) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
  };

  const drawLetterhead = () => {
    if (logo) {
      doc.addImage(logo, 'PNG', MARGIN, 10, 40, 40);

      const watermarkSize = 150;
      doc.saveGraphicsState();
      doc.setGState(doc.GState({ opacity: 0.15 }));
      doc.addImage(logo, 'PNG', (pageWidth - watermarkSize) / 2, (pageHeight - watermarkSize) / 2, watermarkSize, watermarkSize);
      doc.restoreGraphicsState();
    }

    setFont('bold', 12);
    doc.text('P.E. INDUSTRIAL AUTOMATION (PVT). LTD', rightEdge, 15, { align: 'right' });
    setFont('normal', 9);
    doc.text('194/20/12, Thalgahahena Road, Kesbewa,', rightEdge, 22, { align: 'right' });
    doc.text('Piliyandala, Sri Lanka.', rightEdge, 27, { align: 'right' });
    doc.text('+94717694334', rightEdge, 32, { align: 'right' });
    doc.text('+94763995483', rightEdge, 37, { align: 'right' });
    doc.text('VAT No: 179781190-7000', rightEdge, 42, { align: 'right' });
  };

  const newPage = () => {
    doc.addPage();
    drawLetterhead();
    y = CONTENT_TOP;
  };

  const ensureSpace = (height) => {
    if (y + height > bottomLimit) newPage();
  };

  drawLetterhead();

  // ---- Title and details ----
  setFont('bold', 18);
  doc.text(title, pageWidth / 2, y, { align: 'center' });
  y += 12;

  setFont('normal', 10);
  details.forEach((text, index) => doc.text(text, rightEdge, y + index * 6, { align: 'right' }));

  const customer = record.customerInfo;
  const customerLines = [
    `To: ${customer.name}`,
    customer.address && `Address: ${customer.address}`,
    `Phone: ${customer.phone}`,
    customer.email && `Email: ${customer.email}`,
    customer.vatNo && `Customer VAT No: ${customer.vatNo}`
  ].filter(Boolean);

  const detailsTop = y;
  customerLines.forEach((text) => {
    doc.splitTextToSize(cleanText(text), 100).forEach((line) => {
      doc.text(line, MARGIN, y);
      y += 5.5;
    });
  });
  y = Math.max(y, detailsTop + details.length * 6) + 4;

  // ---- Items table ----
  const columns = [
    { title: ['NO.'], width: 10 },
    { title: ['ITEM'], width: 85 },
    { title: ['QTY'], width: 17 },
    { title: ['UNIT PRICE', '(LKR, VAT incl.)'], width: 34 },
    { title: ['AMOUNT', '(LKR, VAT incl.)'], width: contentWidth - 146 }
  ];
  let columnX = MARGIN;
  columns.forEach((column) => {
    column.x = columnX;
    column.center = columnX + column.width / 2;
    columnX += column.width;
  });

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.2);

  const drawColumnBorders = (top, height) =>
    columns.forEach((column) => doc.rect(column.x, top, column.width, height));

  const drawTableHeader = () => {
    const height = 10;
    doc.setFillColor(240, 240, 240);
    doc.rect(MARGIN, y, contentWidth, height, 'F');
    drawColumnBorders(y, height);
    columns.forEach(({ title, center }) => {
      setFont('bold', 9);
      doc.text(title[0], center, y + (title.length > 1 ? 4 : 6), { align: 'center' });
      if (title[1]) {
        setFont('normal', 7);
        doc.text(title[1], center, y + 8, { align: 'center' });
      }
    });
    y += height;
  };

  ensureSpace(35);
  drawTableHeader();

  record.items.forEach((item, index) => {
    const itemColumn = columns[1];

    // Everything in the item cell as a flat list of printable lines, so a long
    // description can continue on the next page
    const lines = [];
    const addLines = (text, style, size, height) => {
      setFont(style, size);
      doc.splitTextToSize(cleanText(text), itemColumn.width - 6)
        .forEach((line) => lines.push({ text: line, style, size, height }));
    };
    addLines(item.name, 'bold', 10, 4.8);
    if (item.itemId) addLines(`ID: ${item.itemId}`, 'normal', 8, 3.8);
    if (item.serialNumbers?.length > 0) addLines(`S/N: ${item.serialNumbers.join(', ')}`, 'normal', 8, 3.8);
    if (item.warrantyMonths > 0) addLines(`Warranty: ${item.warrantyMonths} months`, 'normal', 8, 3.8);
    if (item.description?.trim()) addLines(item.description, 'normal', 8, 3.8);

    let next = 0;
    let isFirstPart = true;
    while (next < lines.length) {
      const padding = 5;
      // Don't start a row at the very bottom of a page
      if (y + 20 > bottomLimit) {
        newPage();
        drawTableHeader();
      }

      const part = [];
      let height = padding;
      while (next < lines.length && y + height + lines[next].height <= bottomLimit) {
        part.push(lines[next]);
        height += lines[next].height;
        next += 1;
      }
      height = Math.max(height, 14);

      drawColumnBorders(y, height);

      let lineY = y + 5;
      part.forEach((line) => {
        setFont(line.style, line.size);
        doc.text(line.text, itemColumn.x + 3, lineY);
        lineY += line.height;
      });

      if (isFirstPart) {
        setFont('normal', 9);
        doc.text(String(index + 1), columns[0].center, y + 5, { align: 'center' });
        doc.text(`${item.quantity} NOS`, columns[2].center, y + 5, { align: 'center' });
        doc.text(formatNumberWithCommas(item.unitPrice), columns[3].x + columns[3].width - 2, y + 5, { align: 'right' });
        doc.text(formatNumberWithCommas(item.totalPrice), columns[4].x + columns[4].width - 2, y + 5, { align: 'right' });
        isFirstPart = false;
      }

      y += height;
    }
  });
  y += 8;

  // ---- Extra charges ----
  if (record.extras?.length > 0) {
    ensureSpace(16);
    setFont('bold', 10);
    doc.text('EXTRA CHARGES:', MARGIN, y);
    y += 6;
    record.extras.forEach((extra) => {
      setFont('normal', 9);
      const lines = doc.splitTextToSize(`• ${cleanText(extra.description)}`, contentWidth - 45);
      ensureSpace(lines.length * 5);
      doc.text(`Rs. ${formatNumberWithCommas(extra.amount)}`, rightEdge, y, { align: 'right' });
      lines.forEach((line) => {
        doc.text(line, MARGIN + 3, y);
        y += 5;
      });
    });
    y += 4;
  }

  // ---- Summary ----
  const summaryRows = [
    ['Subtotal (excluding VAT):', record.subtotal, ''],
    record.vatAmount > 0 && ['VAT:', record.vatAmount, ''],
    record.discountAmount > 0 && ['Discount:', record.discountAmount, '-'],
    record.extrasTotal > 0 && ['Extra Charges:', record.extrasTotal, '']
  ].filter(Boolean);

  const words = `SAY TOTAL: ${numberToWords(Math.floor(record.finalTotal))}`;
  setFont('normal', 10);
  const wordLines = doc.splitTextToSize(words, contentWidth);

  ensureSpace(24 + summaryRows.length * 6 + wordLines.length * 5);
  doc.setLineWidth(0.5);
  doc.line(MARGIN, y, rightEdge, y);
  y += 7;
  summaryRows.forEach(([label, amount, sign]) => {
    doc.text(label, MARGIN, y);
    doc.text(`${sign}Rs. ${formatNumberWithCommas(amount)}`, rightEdge, y, { align: 'right' });
    y += 6;
  });
  doc.line(MARGIN, y - 2, rightEdge, y - 2);
  y += 5;
  setFont('bold', 13);
  doc.text('TOTAL AMOUNT:', MARGIN, y);
  doc.text(`Rs. ${formatNumberWithCommas(record.finalTotal)}`, rightEdge, y, { align: 'right' });
  y += 8;
  setFont('normal', 10);
  wordLines.forEach((line) => {
    doc.text(line, MARGIN, y);
    y += 5;
  });
  y += 6;

  // ---- Payment records ----
  if (payments) {
    const paymentColumns = [
      { title: 'NO.', width: 12 },
      { title: 'DATE', width: 38 },
      { title: 'PAYMENT METHOD', width: contentWidth - 95 },
      { title: 'AMOUNT (LKR)', width: 45 }
    ];
    const rowHeight = 7;
    const drawPaymentRow = (cells, style) => {
      setFont(style, 9);
      doc.setLineWidth(0.2);
      let x = MARGIN;
      paymentColumns.forEach((column, index) => {
        const isAmount = index === paymentColumns.length - 1;
        doc.rect(x, y, column.width, rowHeight);
        doc.text(cells[index], isAmount ? x + column.width - 2 : x + 2, y + 4.8, { align: isAmount ? 'right' : 'left' });
        x += column.width;
      });
      y += rowHeight;
    };

    ensureSpace(30);
    setFont('bold', 11);
    doc.text('PAYMENT RECORDS:', MARGIN, y);
    y += 4;
    if (record.payments.length === 0) {
      setFont('normal', 9);
      doc.text('No payments received yet.', MARGIN, y + 3);
      y += 6;
    } else {
      const header = paymentColumns.map((column) => column.title);
      drawPaymentRow(header, 'bold');
      record.payments.forEach((payment, index) => {
        if (y + rowHeight > bottomLimit) {
          newPage();
          drawPaymentRow(header, 'bold');
        }
        setFont('normal', 9);
        const [method] = doc.splitTextToSize(
          cleanText(formatPaymentMethod(payment.method, payment.chequeNumber)),
          paymentColumns[2].width - 4
        );
        drawPaymentRow([String(index + 1), formatDate(payment.date), method, formatNumberWithCommas(payment.amount)], 'normal');
      });
    }
    y += 7;

    ensureSpace(18);
    setFont('normal', 10);
    doc.text('Total Paid:', MARGIN, y);
    doc.text(`Rs. ${formatNumberWithCommas(record.paidAmount)}`, rightEdge, y, { align: 'right' });
    y += 6;
    setFont('bold', 11);
    const dueText = record.remainingAmount > 0 && record.dueDate ? ` (due by ${formatDate(record.dueDate)})` : '';
    doc.text(`Balance to be Paid${dueText}:`, MARGIN, y);
    doc.text(`Rs. ${formatNumberWithCommas(record.remainingAmount)}`, rightEdge, y, { align: 'right' });
    y += 9;
  }

  // ---- Terms and conditions (one term per line) ----
  const terms = (record.termsAndConditions || '')
    .split('\n')
    .map((term) => cleanText(term).trim())
    .filter(Boolean);

  if (terms.length > 0) {
    ensureSpace(20);
    setFont('bold', 11);
    doc.text('TERMS & CONDITIONS:', MARGIN, y);
    y += 6;
    terms.forEach((term, index) => {
      setFont('normal', 9);
      const lines = doc.splitTextToSize(term, contentWidth - 8);
      // Keep a term on one page, unless it is too long to ever fit
      ensureSpace(Math.min(lines.length * 4.3, 60));
      doc.text(`${index + 1}.`, MARGIN, y);
      lines.forEach((line) => {
        ensureSpace(4.3);
        setFont('normal', 9);
        doc.text(line, MARGIN + 7, y);
        y += 4.3;
      });
      y += 1.7;
    });
    y += 6;
  }

  // ---- Closing ----
  const thanks = ['Thank You.', 'Yours Faithfully,', 'P.E.INDUSTRIAL AUTOMATION (PVT).LTD'];
  const approval = ['Approved', 'Pradeep Jayawardana', 'Director'];
  if (payments) {
    // Side by side, so that a typical sales order fits on one page
    ensureSpace(12);
    setFont('normal', 10);
    thanks.forEach((line, index) => doc.text(line, MARGIN, y + index * 5));
    approval.forEach((line, index) => doc.text(line, rightEdge, y + index * 5, { align: 'right' }));
  } else {
    ensureSpace(32);
    setFont('normal', 10);
    thanks.forEach((line, index) => doc.text(line, MARGIN, y + index * 5));
    approval.forEach((line, index) => doc.text(line, MARGIN, y + 20 + index * 5));
  }

  // ---- Footer ----
  const totalPages = doc.internal.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    setFont('normal', 8);
    doc.text('Note: Computer Generated Document', MARGIN, pageHeight - 10);
    doc.text(`Page ${page} of ${totalPages}`, rightEdge, pageHeight - 10, { align: 'right' });
  }

  return doc;
};

const downloadPDF = async (record, options, filename) => {
  try {
    let logo = null;
    try {
      logo = await loadImageAsBase64('/images/logo1.png');
    } catch (error) {
      console.warn('Could not load logo:', error);
    }

    buildSalesDocumentPDF(record, options, logo).save(filename);
    return { success: true, filename };
  } catch (error) {
    console.error('Error generating PDF:', error);
    return { success: false, message: 'Failed to generate the PDF' };
  }
};

export const downloadProformaInvoicePDF = (proforma) => downloadPDF(proforma, {
  title: 'PROFORMA INVOICE',
  details: [
    `Proforma Invoice No: ${proforma.proformaNumber}`,
    `Date: ${formatDate(proforma.createdAt)}`
  ]
}, `Proforma_Invoice_${proforma.proformaNumber}.pdf`);

export const downloadSalesOrderPDF = (salesOrder) => downloadPDF(salesOrder, {
  title: 'SALES ORDER',
  details: [
    `Sales Order No: ${salesOrder.salesOrderNumber}`,
    `Date: ${formatDate(salesOrder.createdAt)}`,
    salesOrder.proformaNumber && `Proforma Invoice No: ${salesOrder.proformaNumber}`,
    salesOrder.expectedDeliveryDate && `Expected Delivery: ${formatDate(salesOrder.expectedDeliveryDate)}`,
    salesOrder.invoiceNumber && `Invoice No: ${salesOrder.invoiceNumber}`
  ].filter(Boolean),
  payments: true
}, `Sales_Order_${salesOrder.salesOrderNumber}.pdf`);
