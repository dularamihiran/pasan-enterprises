import { useState } from 'react';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import SalesDocumentForm, { cardClass, inputClass } from './SalesDocumentForm';
import { proformaInvoiceAPI } from '../services/apiService';
import { DEFAULT_PROFORMA_TERMS, MAX_TERMS_LENGTH } from '../constants/proformaTerms';

// Create form for a proforma invoice. Calls onCreated(savedProforma) after saving.
const ProformaInvoiceForm = ({ onBack, onCreated }) => {
  const [terms, setTerms] = useState(DEFAULT_PROFORMA_TERMS);

  const handleSave = async (details) => {
    const response = await proformaInvoiceAPI.create({ ...details, termsAndConditions: terms });
    await onCreated(response.data.data);
  };

  return (
    <SalesDocumentForm
      title="Add Proforma Invoice"
      subtitle="The proforma invoice number is given automatically when you save"
      documentName="proforma invoice"
      backLabel="Back to Proforma Invoices"
      itemsTitle="Proforma Invoice Items"
      defaultVatPercentage={18}
      sectionsChanged={terms !== DEFAULT_PROFORMA_TERMS}
      validateSections={() => (terms.trim() ? '' : 'Please enter the terms and conditions')}
      onBack={onBack}
      onSave={handleSave}
    >
      {() => (
        <div className={`${cardClass} mb-6`}>
          <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
            <label htmlFor="proforma-terms" className="text-lg sm:text-xl font-bold text-slate-800">Terms & Conditions *</label>
            {terms !== DEFAULT_PROFORMA_TERMS && (
              <button onClick={() => setTerms(DEFAULT_PROFORMA_TERMS)} className="inline-flex items-center text-sm text-violet-700 hover:text-violet-900">
                <ArrowPathIcon className="w-4 h-4 mr-1" />
                Reset to default
              </button>
            )}
          </div>
          <p className="text-sm text-slate-600 mb-3">Write each term on a new line. They are numbered automatically on the PDF.</p>
          <textarea
            id="proforma-terms"
            rows="12"
            maxLength={MAX_TERMS_LENGTH}
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            className={`${inputClass} text-sm leading-relaxed`}
          />
        </div>
      )}
    </SalesDocumentForm>
  );
};

export default ProformaInvoiceForm;
