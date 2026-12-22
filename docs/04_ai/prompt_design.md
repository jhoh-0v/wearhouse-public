# Prompt Design Guidelines

This document defines the prompt design guidelines used by AI systems in the WearHouse platform.

The purpose of this document is to standardize how prompts are constructed when interacting with language models.

Well-designed prompts are critical for reducing hallucination and ensuring that AI outputs follow system constraints.

This document defines the principles used when designing prompts for AI tasks.

---

# Purpose

Prompt design ensures that AI models generate structured and predictable outputs.

The guidelines in this document help achieve the following goals:

reduce hallucination  
enforce structured outputs  
improve recommendation quality  
maintain compatibility with backend validation  

All prompts used in the system should follow these guidelines.

---

# Prompt Structure

Prompts should follow a consistent structure.

Typical prompt structure includes:

system instructions  
task description  
input data  
output format specification  
generation constraints  

Each section helps guide the model toward producing valid outputs.

---

# System Instructions

Prompts should begin with clear system instructions.

These instructions define the role of the model and the constraints that apply.

Examples of system instructions include:

generate outfit recommendations using the provided clothing items  
only reference clothing items provided in the input  
do not invent clothing items or identifiers  

Clear instructions help prevent hallucinated outputs.

---

# Task Description

The prompt must clearly describe the task the AI model is expected to perform.

The description should include:

the goal of the task  
the type of output required  
any relevant constraints  

Ambiguous tasks increase the likelihood of hallucinated outputs.

---

# Input Data Presentation

Input data should be structured and clearly labeled.

Examples of input data include:

clothing item metadata  
user context information  
candidate clothing items  

Inputs should be formatted in a way that is easy for the model to interpret.

The backend is responsible for preparing all input data.

---

# Output Format Specification

Prompts must explicitly define the expected output format.

The output format should be:

structured  
consistent  
compatible with backend processing  

For recommendation generation, the model produces an intermediate structure that will later be normalized by the backend.

The canonical output schema is defined in:

docs/04_ai/recommendation_contract.md

---

# Output Constraints

Prompts must clearly state output restrictions.

The model must not:

invent clothing items  
generate unknown identifiers  
introduce fields outside the defined structure  
reference items not present in the input data  

These constraints significantly reduce hallucination.

---

# Deterministic Behavior

Prompts should be designed to encourage deterministic and consistent outputs.

Strategies include:

explicit output format definitions  
limited generation scope  
clear constraints  

Reducing ambiguity improves reliability.

---

# Backend Responsibility

Prompt design alone cannot guarantee valid outputs.

The backend must still validate all AI-generated results.

Backend validation ensures that:

schemas are respected  
entity references are valid  
unexpected fields are rejected  

Prompt design complements backend validation but does not replace it.

---

# Safety Rules

Prompts must enforce the hallucination prevention policies defined in:

docs/governance/ai_hallucination_prevention.md

AI systems must never generate entities or fields that violate canonical schemas.

---

# Prompt Evolution

Prompt designs may evolve over time as models improve.

When prompts are modified:

documentation should be updated  
output compatibility must be verified  
backend validation rules must remain valid  

Prompt changes must not break system contracts.

---

# Summary

Prompt design plays a critical role in safe and reliable AI integration.

The guidelines in this document ensure that:

AI prompts remain structured  
hallucination risks are minimized  
AI outputs remain compatible with backend validation  

All AI prompts used in the WearHouse system should follow these guidelines.