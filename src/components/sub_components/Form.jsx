import { useState } from 'react';
import partnerCategories from '../../data/partnerCategories';
import { PLACEHOLDER_URL } from '../../data/site';
import { api } from '../../utils/api';
import '../../Styles/affiliatePage/affiliate_form.css';

const emptyForm = (category) => ({
  fullName: '',
  email: '',
  weAreLookingFor: category,
  companyLink: '',
  jobTitle: '',
  referralReason: '',
  agreedToTerms: false,
  website: '', // honeypot — hidden from people, bots fill it in
});

/**
 * Affiliate / partnership application form, submitted to the backend (POST /api/applications).
 * - title: page heading
 * - dropDownTitle: placeholder text of the category select
 * - programName: used in the success message ("affiliate", "partnership")
 */
export default function Form({
  title = 'Join In Our Affiliate Program',
  dropDownTitle = 'What Are We Looking?',
  programName = 'affiliate',
}) {
  const [formData, setFormData] = useState(() => emptyForm(dropDownTitle));
  const [status, setStatus] = useState('idle'); // idle | submitting | success | error
  const [errorMessage, setErrorMessage] = useState('');

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const fail = (message) => {
    setErrorMessage(message);
    setStatus('error');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.fullName || !formData.email || !formData.agreedToTerms) {
      return fail('Please fill in the required fields and agree to the terms.');
    }
    if (formData.weAreLookingFor === dropDownTitle) {
      return fail(`Please select an option for "${dropDownTitle}".`);
    }

    setStatus('submitting');
    setErrorMessage('');
    try {
      await api('/api/applications', {
        method: 'POST',
        body: { ...formData, program: programName, category: formData.weAreLookingFor },
      });
      setStatus('success');
      setFormData(emptyForm(dropDownTitle));
    } catch (error) {
      console.error('Submission failed:', error);
      const fieldErrors = error.fields ? Object.values(error.fields).join(' ') : '';
      fail(
        fieldErrors ||
          (error.status ? error.message : 'There was an error sending your application. Please check your network and try again.'),
      );
    }
  };

  if (status === 'success') {
    return (
      <div className="hero_header submit_another_application-is_affiliate">
        <div data-scroll-reveal="" className="hero_content is-home">
          <h2 className="hero_heading heading-gradient">Application Sent!</h2>
          <p>Thank you for your interest. Your {programName} application has been received and we will contact you shortly.</p>
          <button type="button" onClick={() => setStatus('idle')} className="affiliate_application-submit_button">
            Submit Another Application
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="hero_header">
      <div data-scroll-reveal="" className="hero_content is-home">
        <h2 className="hero_heading heading-gradient">{title}</h2>

        <form onSubmit={handleSubmit} className="input_container-is_form flex-1" noValidate={false}>
          <input
            type="text"
            name="fullName"
            value={formData.fullName}
            onChange={handleChange}
            placeholder="Full Name*"
            aria-label="Full name"
            autoComplete="name"
            required
          />
          <input
            type="email"
            name="email"
            value={formData.email}
            onChange={handleChange}
            placeholder="Enter Your Email*"
            aria-label="Email"
            autoComplete="email"
            required
          />
          <select
            name="weAreLookingFor"
            value={formData.weAreLookingFor}
            onChange={handleChange}
            aria-label={dropDownTitle}
            required
          >
            <option value={dropDownTitle} disabled>{dropDownTitle}</option>
            {partnerCategories.map(({ value }, i) => (
              <option key={value} value={value}>{`${i + 1}. ${value}`}</option>
            ))}
          </select>
          <input
            type="text"
            name="companyLink"
            value={formData.companyLink}
            onChange={handleChange}
            placeholder="Enter Your Company Name/Link"
            aria-label="Company name or link"
          />
          <input
            type="text"
            name="jobTitle"
            value={formData.jobTitle}
            onChange={handleChange}
            placeholder="Enter Your Job Title"
            aria-label="Job title"
            autoComplete="organization-title"
          />
          <textarea
            name="referralReason"
            value={formData.referralReason}
            onChange={handleChange}
            placeholder="Why Do You Want To Become Our Referral Partner?"
            aria-label="Why do you want to become our referral partner?"
          />

          <input
            type="text"
            name="website"
            value={formData.website}
            onChange={handleChange}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }}
          />

          <div className="terms_condition_radio">
            <div className="terms_condition_inner_container">
              <input
                id="agreedToTerms"
                className="terms_condition_radio_main"
                type="checkbox"
                name="agreedToTerms"
                checked={formData.agreedToTerms}
                onChange={handleChange}
                required
              />
            </div>
            <label htmlFor="agreedToTerms" className="inline">
              By Checking this box you are agreeing with our{' '}
              <a href={PLACEHOLDER_URL} target="_blank" rel="noopener noreferrer">Terms & conditions</a>
            </label>
          </div>

          <button
            type="submit"
            className="affiliate_application-submit_button"
            disabled={status === 'submitting'}
          >
            {status === 'submitting' ? 'Sending...' : 'Submit Application'}
          </button>

          {status === 'error' && errorMessage && (
            <p className="form_error" role="alert">{errorMessage}</p>
          )}
        </form>
      </div>
    </div>
  );
}
