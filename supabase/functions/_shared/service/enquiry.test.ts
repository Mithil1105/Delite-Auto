import { describe, expect, it } from "vitest";
import { enquiryEmail, optionProblem, readEnquiry } from "./enquiry";

const good = { serviceId: "0b9f3a52-6f0e-4b7a-9c39-2a4f7c1e8d11", name: " Asha ", phone: "98765 43210" };

describe("service enquiry", () => {
  it("cleans what the customer typed", () => {
    expect(readEnquiry(good)).toEqual({ enquiry: { serviceId: good.serviceId, option: null, name: "Asha", phone: "+919876543210", email: null, vehicle: null, message: null } });
  });
  it.each([
    [{ serviceId: "x" }, "This service is no longer available"],
    [{ name: "  " }, "Enter your name"],
    [{ phone: "12345" }, "Enter a valid mobile number"],
    [{ phone: 9876543210 }, "Enter a valid mobile number"],
    [{ email: "a@b" }, "Enter a valid email address"],
    [{ message: "x".repeat(2001) }, "That text is too long"],
  ])("refuses %o", (change, error) => {
    expect(readEnquiry({ ...good, ...change })).toEqual({ error });
  });
  it("accepts only a choice the service offers", () => {
    expect(optionProblem(null, [])).toBeNull();
    expect(optionProblem("SUV", ["Sedan", "SUV"])).toBeNull();
    expect(optionProblem(null, ["Sedan"])).toBe("Choose an option");
    expect(optionProblem("Truck", ["Sedan"])).toBe("This choice is no longer available");
  });
  it("never puts a customer's HTML into the email", () => {
    const read = readEnquiry({ ...good, message: "<img src=x>" });
    expect("enquiry" in read && enquiryEmail("PPF", read.enquiry)).toContain("&lt;img src=x&gt;");
  });
});
