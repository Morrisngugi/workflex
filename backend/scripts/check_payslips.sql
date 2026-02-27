-- Query companies with logos
SELECT id, name, logo FROM company;

-- Query payslips with company logos
SELECT 
    p.id, 
    p."employeeId", 
    p."companyId", 
    c.name as company_name, 
    c.logo, 
    p."netSalary", 
    p.status 
FROM payslip p 
LEFT JOIN company c ON p."companyId" = c.id 
ORDER BY p.id DESC 
LIMIT 10;

-- Count payslips with and without logos
SELECT 
    COUNT(*) as total_payslips,
    COUNT(c.logo) as payslips_with_logo,
    COUNT(*) - COUNT(c.logo) as payslips_without_logo
FROM payslip p 
LEFT JOIN company c ON p."companyId" = c.id;
